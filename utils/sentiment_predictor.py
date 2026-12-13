"""Final 3-class sentiment model: TF-IDF plus five pretrained models, combined.

The notebook trains it and app.py predicts with it, so both use exactly this code.
No LLM, no fine-tuning, emojis deleted. Put this file in the utils/ folder.
"""
import hashlib
import html
import re
import unicodedata
from pathlib import Path

import contractions
import joblib
import numpy as np
import regex
import torch
from sentence_transformers import SentenceTransformer
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GridSearchCV, StratifiedKFold, cross_val_predict
from sklearn.pipeline import make_pipeline, make_union
from sklearn.preprocessing import StandardScaler
from transformers import AutoModelForSequenceClassification, AutoTokenizer

SENTIMENT = 'cardiffnlp/twitter-roberta-base-sentiment-latest'
EMOTION = 'SamLowe/roberta-base-go_emotions'
ENCODERS = {  # name: text prefix the model expects
    'BAAI/bge-small-en-v1.5': '',
    'BAAI/bge-large-en-v1.5': '',
    'intfloat/e5-large-v2': 'query: ',
}
LABELS = ['Negative', 'Neutral', 'Positive']
EMPTY_LABEL = 'Neutral'  # used when nothing is left after cleaning, e.g. an emoji-only comment
EMOJI = regex.compile(r'(?=\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|[#*0-9]\uFE0F?\u20E3)\X')


def clean(text):
    """Delete emojis, URLs, timestamps and HTML. Capital letters are kept."""
    t = unicodedata.normalize('NFKC', html.unescape(str(text))).replace('’', "'").replace('‘', "'")
    t = re.sub(r'https?://\S+|www\.\S+', ' ', t)
    t = re.sub(r'\b(?:\d+:)?\d{1,2}:\d{2}\b', ' ', t)
    t = re.sub(r'</?[A-Za-z][^>]*>', ' ', t)
    t = EMOJI.sub(' ', t)
    return re.sub(r'\s+', ' ', t).strip()


def lowered(texts):
    """Extra cleaning for the TF-IDF part only."""
    return [contractions.fix(t).lower() for t in texts]


class Features:
    """Runs the pretrained models. Each one is loaded once and kept in memory."""

    def __init__(self, cache_dir=None, device=None):
        self.device = device or ('cuda' if torch.cuda.is_available()
                                 else 'mps' if torch.backends.mps.is_available() else 'cpu')
        self.cache_dir = Path(cache_dir) if cache_dir else None
        self._loaded = {}

    def _cached(self, tag, texts, compute):
        if self.cache_dir is None:
            return np.asarray(compute(), dtype=np.float32)
        key = hashlib.sha1('\0'.join([tag, *texts]).encode()).hexdigest()[:16]
        path = self.cache_dir / f'{key}.npy'
        if path.exists():
            return np.load(path)
        values = np.asarray(compute(), dtype=np.float32)
        path.parent.mkdir(parents=True, exist_ok=True)
        np.save(path, values)
        return values

    def _classify(self, name, texts):
        def compute():
            if name not in self._loaded:
                self._loaded[name] = (
                    AutoTokenizer.from_pretrained(name),
                    AutoModelForSequenceClassification.from_pretrained(name).to(self.device).eval())
            tokenizer, model = self._loaded[name]
            order = np.argsort([len(t) for t in texts])
            out = np.zeros((len(texts), model.config.num_labels), dtype=np.float32)
            with torch.no_grad():
                for start in range(0, len(texts), 32):
                    idx = order[start:start + 32]
                    batch = tokenizer([texts[i] for i in idx], padding=True, truncation=True,
                                      max_length=256, return_tensors='pt').to(self.device)
                    logits = model(**batch).logits
                    probs = logits.softmax(-1) if name == SENTIMENT else logits.sigmoid()
                    out[idx] = probs.cpu().numpy()
            if name == SENTIMENT:  # put columns in LABELS order
                position = {label.lower(): int(i) for i, label in model.config.id2label.items()}
                out = out[:, [position[label.lower()] for label in LABELS]]
            return out
        return self._cached(name, texts, compute)

    def _embed(self, name, prefix, texts):
        def compute():
            if name not in self._loaded:
                model = SentenceTransformer(name, device=self.device)
                model.max_seq_length = 256
                self._loaded[name] = model
            return self._loaded[name].encode([prefix + t for t in texts], batch_size=32,
                                             normalize_embeddings=True, show_progress_bar=len(texts) > 100)
        return self._cached(name + prefix, texts, compute)

    def __call__(self, texts):
        """Cleaned texts -> (sentiment scores, emotion scores, list of embeddings)."""
        with_users = [re.sub(r'@\w+', '@user', t) for t in texts]
        return (self._classify(SENTIMENT, with_users), self._classify(EMOTION, texts),
                [self._embed(name, prefix, texts) for name, prefix in ENCODERS.items()])


def _logp(p):
    return np.log(np.clip(p, 1e-6, 1))


def _fit_head(estimator, x, y):
    """Fit on all training rows; return out-of-fold probabilities for the combiner."""
    folds = StratifiedKFold(5, shuffle=True, random_state=42)
    out_of_fold = cross_val_predict(estimator, x, y, cv=folds, method='predict_proba')
    estimator.fit(x, y)
    return out_of_fold


class SentimentModel:
    def __init__(self, features=None):
        self.features = features or Features()
        self.tfidf = self.heads = self.final = None

    def fit(self, texts, labels, outputs):
        """texts: cleaned training comments. outputs: what Features returns for them."""
        sentiment, emotion, embeddings = outputs
        self.tfidf = make_pipeline(make_union(
            TfidfVectorizer(tokenizer=str.split, token_pattern=None, ngram_range=(1, 2), min_df=2, sublinear_tf=True),
            TfidfVectorizer(analyzer='char_wb', ngram_range=(2, 5), min_df=2, sublinear_tf=True)),
            LogisticRegression(C=4, max_iter=3000))
        columns = [_logp(_fit_head(self.tfidf, lowered(texts), labels)), _logp(sentiment), _logp(emotion)]
        self.heads = []
        for x in embeddings:
            head = GridSearchCV(LogisticRegression(max_iter=3000), {'C': [1, 4, 16]}, cv=3)
            columns.append(_logp(_fit_head(head, x, labels)))
            self.heads.append(head)
        self.final = make_pipeline(StandardScaler(),
                                   GridSearchCV(LogisticRegression(max_iter=5000), {'C': [0.01, 0.1, 1]}, cv=5))
        self.final.fit(np.hstack(columns), labels)
        return self

    def probabilities(self, texts, outputs):
        sentiment, emotion, embeddings = outputs
        columns = [_logp(self.tfidf.predict_proba(lowered(texts))), _logp(sentiment), _logp(emotion)]
        columns += [_logp(head.predict_proba(x)) for head, x in zip(self.heads, embeddings)]
        return self.final.predict_proba(np.hstack(columns))

    def predict(self, comments):
        """Raw comments -> [{'label': ..., 'confidence': ...}, ...] in the same order."""
        if not comments:
            return []
        texts = [clean(c) for c in comments]
        results = []
        for text, p in zip(texts, self.probabilities(texts, self.features(texts))):
            if not text:
                results.append({'label': EMPTY_LABEL, 'confidence': 0.0})
            else:
                best = p.argmax()
                results.append({'label': str(self.final.classes_[best]), 'confidence': round(float(p[best]), 4)})
        return results

    def save(self, path):
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        joblib.dump({'tfidf': self.tfidf, 'heads': self.heads, 'final': self.final}, path, compress=3)

    @classmethod
    def load(cls, path, features=None):
        """Only load files you created yourself: joblib files can run code."""
        model = cls(features)
        vars(model).update(joblib.load(path))
        return model
