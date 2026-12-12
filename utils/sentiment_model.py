"""From-scratch sentiment model (no pretrained models): shared by training and the app.

Keeping the model classes in this importable module means a saved model can be loaded
from anywhere (scratch_sentiment.py, app.py, a notebook) with `SentimentModel.load(path)`.
"""
import html
import re
import unicodedata

import contractions
import joblib
import numpy as np
import regex
import scipy.sparse as sp
from scipy.special import softmax
from sklearn.feature_extraction.text import CountVectorizer, TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import Normalizer, StandardScaler

LABELS = ["Negative", "Neutral", "Positive"]
EMOJI_RE = regex.compile(
    r"(?=\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|[#*0-9]️?⃣)\X")


def clean(text):
    text = unicodedata.normalize("NFKC", html.unescape(str(text))).replace("’", "'").replace("‘", "'")
    text = contractions.fix(text)
    text = re.sub(r"https?://\S+|www\.\S+", " ", text)
    text = re.sub(r"\b(?:\d+:)?\d{1,2}:\d{2}\b", " ", text)          # video timestamps
    text = EMOJI_RE.sub(lambda m: f" {m.group(0)} ", text)            # keep emojis as separate tokens
    return re.sub(r"\s+", " ", text.lower()).strip()


class NBSVM:
    """One-vs-rest NB-weighted logistic regression on binary n-gram features (Wang & Manning, 2012)."""

    def __init__(self, C=0.3):
        self.C = C
        self.word = CountVectorizer(tokenizer=str.split, token_pattern=None, lowercase=False,
                                    ngram_range=(1, 3), min_df=2, binary=True)
        self.char = CountVectorizer(analyzer="char_wb", lowercase=False, ngram_range=(2, 5),
                                    min_df=2, binary=True)

    def _x(self, texts, fit=False):
        if fit:
            return sp.hstack([self.word.fit_transform(texts), self.char.fit_transform(texts)]).tocsr()
        return sp.hstack([self.word.transform(texts), self.char.transform(texts)]).tocsr()

    def fit(self, texts, y):
        X = self._x(texts, fit=True)
        self.ratios_, self.models_ = [], []
        for k in range(len(LABELS)):
            pos, neg = 1 + X[y == k].sum(0), 1 + X[y != k].sum(0)
            r = np.asarray(np.log((pos / pos.sum()) / (neg / neg.sum()))).ravel()
            self.ratios_.append(r)
            self.models_.append(LogisticRegression(C=self.C, max_iter=3000)
                                .fit(X.multiply(r).tocsr(), (y == k).astype(int)))
        return self

    def predict_proba(self, texts):
        X = self._x(texts)
        scores = np.column_stack([m.decision_function(X.multiply(r).tocsr())
                                  for m, r in zip(self.models_, self.ratios_)])
        return softmax(2 * scores, axis=1)


class TfidfLR:
    """Logistic Regression on word+char TF-IDF, plus optional VADER lexicon/emoji/style features.

    Input is a list of (raw_text, cleaned_text) pairs: the lexicon features use the raw text.
    """

    def __init__(self, C=4.0, lexicon=True):
        self.C, self.lexicon = C, lexicon
        self.word = TfidfVectorizer(tokenizer=str.split, token_pattern=None, lowercase=False,
                                    ngram_range=(1, 2), min_df=2, max_df=0.95, sublinear_tf=True)
        self.char = TfidfVectorizer(analyzer="char_wb", lowercase=False, ngram_range=(2, 5),
                                    min_df=2, sublinear_tf=True)
        self.norm = Normalizer()
        if lexicon:
            from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer
            self.vader = SentimentIntensityAnalyzer()
            self.scaler = StandardScaler()

    def _extra(self, raws):
        rows = []
        for raw in raws:
            v = self.vader.polarity_scores(raw)
            rows.append([v["neg"], v["neu"], v["pos"], v["compound"], raw.count("!"), raw.count("?"),
                         sum(ch.isupper() for ch in raw) / max(1, len(raw)), len(raw.split()),
                         len(EMOJI_RE.findall(raw))])
        return np.array(rows)

    def _x(self, raws, texts, fit=False):
        texts = list(texts)
        if fit:
            X = self.norm.fit_transform(sp.hstack([self.word.fit_transform(texts),
                                                   self.char.fit_transform(texts)]))
        else:
            X = self.norm.transform(sp.hstack([self.word.transform(texts), self.char.transform(texts)]))
        if self.lexicon:
            F = self._extra(list(raws))
            F = self.scaler.fit_transform(F) if fit else self.scaler.transform(F)
            X = sp.hstack([X, sp.csr_matrix(0.3 * F)])
        return X.tocsr()

    def fit(self, raws, texts, y):
        self.model = LogisticRegression(C=self.C, max_iter=3000).fit(self._x(raws, texts, fit=True), y)
        return self

    def predict_proba(self, raws, texts):
        return self.model.predict_proba(self._x(raws, texts))


class SentimentModel:
    """The final ensemble: average of NB-SVM and TF-IDF LR, plus a confidence cutoff.

    Predictions below the cutoff are reported as uncertain (confident mode).
    """

    def __init__(self, nb_weight=0.5, lexicon=True):
        self.nb_weight = nb_weight
        self.nb = NBSVM()
        self.lr = TfidfLR(lexicon=lexicon)
        self.threshold = None
        self.labels = LABELS

    def fit(self, raws, y):
        raws = [str(r) for r in raws]
        texts = [clean(r) for r in raws]
        y = np.asarray(y)
        self.nb.fit(texts, y)
        self.lr.fit(raws, texts, y)
        return self

    def predict_proba(self, raws):
        raws = [str(r) for r in raws]
        texts = [clean(r) for r in raws]
        return (self.nb_weight * self.nb.predict_proba(texts)
                + (1 - self.nb_weight) * self.lr.predict_proba(raws, texts))

    def predict(self, raws):
        """Return one dict per text: label, confidence, uncertain, probabilities."""
        proba = self.predict_proba(raws)
        out = []
        for p in proba:
            k = int(p.argmax())
            conf = float(p[k])
            out.append({
                "label": LABELS[k],
                "confidence": round(conf, 4),
                "uncertain": self.threshold is not None and conf < self.threshold,
                "probabilities": {name: round(float(v), 4) for name, v in zip(LABELS, p)},
            })
        return out

    def save(self, path):
        joblib.dump(self, path)

    @staticmethod
    def load(path):
        model = joblib.load(path)
        if not isinstance(model, SentimentModel):
            raise TypeError(f"{path} is not a SentimentModel")
        return model
