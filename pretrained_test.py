"""3-class sentiment with pretrained transformers: no LLM, no fine-tuning, emojis deleted.

Run from the repo root, on main:
    pip install "torch>=2.6" transformers sentence-transformers scikit-learn pandas regex contractions
    git fetch origin
    python pretrained_test.py --fast   # shorter run for a CPU
    python pretrained_test.py          # full run; reuses the saved model outputs

Scores the VALIDATION split only. The test split is left untouched.
"""
import argparse, hashlib, html, io, re, subprocess, unicodedata, warnings
from pathlib import Path

import contractions
import numpy as np
import pandas as pd
import regex
import torch
from sentence_transformers import SentenceTransformer
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import f1_score, recall_score
from sklearn.model_selection import GridSearchCV, StratifiedKFold, cross_val_predict
from sklearn.pipeline import make_pipeline, make_union
from sklearn.preprocessing import StandardScaler
from tqdm import tqdm
from transformers import AutoModelForSequenceClassification, AutoTokenizer

SENTIMENT = 'cardiffnlp/twitter-roberta-base-sentiment-latest'
EMOTION = 'SamLowe/roberta-base-go_emotions'
ENCODERS = {  # name: text prefix the model expects
    'BAAI/bge-small-en-v1.5': '',  # the repo's current encoder, for reference
    'BAAI/bge-large-en-v1.5': '',
    'intfloat/e5-large-v2': 'query: ',
}
warnings.filterwarnings('ignore', category=FutureWarning)  # scikit-learn deprecation notices
LABELS = ['Negative', 'Neutral', 'Positive']  # alphabetical, same as sklearn classes_
OUT = Path('results/pretrained_test')
DEVICE = 'cuda' if torch.cuda.is_available() else 'mps' if torch.backends.mps.is_available() else 'cpu'
EMOJI = regex.compile(r'(?=\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|[#*0-9]\uFE0F?\u20E3)\X')


def clean(text):
    """For transformers: delete emojis, URLs, timestamps and HTML. Capital letters are kept."""
    t = unicodedata.normalize('NFKC', html.unescape(str(text))).replace('’', "'").replace('‘', "'")
    t = re.sub(r'https?://\S+|www\.\S+', ' ', t)
    t = re.sub(r'\b(?:\d+:)?\d{1,2}:\d{2}\b', ' ', t)
    t = re.sub(r'</?[A-Za-z][^>]*>', ' ', t)
    t = EMOJI.sub(' ', t)
    return re.sub(r'\s+', ' ', t).strip()


def cached(tag, texts, compute):
    key = hashlib.sha1('\0'.join([tag, *texts]).encode()).hexdigest()[:16]
    path = OUT / 'cache' / f'{key}.npy'
    if path.exists():
        return np.load(path)
    values = np.asarray(compute(), dtype=np.float32)
    path.parent.mkdir(parents=True, exist_ok=True)
    np.save(path, values)
    return values


def classify(name, texts, sentiment):
    """Run a ready-made classifier as it is. No training."""
    def compute():
        print(f'Running {name} ...', flush=True)
        tokenizer = AutoTokenizer.from_pretrained(name)
        model = AutoModelForSequenceClassification.from_pretrained(name).to(DEVICE).eval()
        order = np.argsort([len(t) for t in texts])
        out = np.zeros((len(texts), model.config.num_labels), dtype=np.float32)
        with torch.no_grad():
            for start in tqdm(range(0, len(texts), 32), desc=name.split('/')[-1]):
                idx = order[start:start + 32]
                batch = tokenizer([texts[i] for i in idx], padding=True, truncation=True,
                                  max_length=256, return_tensors='pt').to(DEVICE)
                logits = model(**batch).logits
                probs = logits.softmax(-1) if sentiment else logits.sigmoid()
                out[idx] = probs.cpu().numpy()
        if sentiment:  # put columns in LABELS order
            position = {label.lower(): int(i) for i, label in model.config.id2label.items()}
            out = out[:, [position[label.lower()] for label in LABELS]]
        return out
    return cached(name, texts, compute)


def embed(name, prefix, texts):
    def compute():
        print(f'Embedding with {name} ...', flush=True)
        model = SentenceTransformer(name, device=DEVICE)
        model.max_seq_length = 256
        return model.encode([prefix + t for t in texts], batch_size=32,
                            normalize_embeddings=True, show_progress_bar=True)
    return cached(name + prefix, texts, compute)


def head(estimator, train_x, train_y, val_x):
    """Return out-of-fold train probabilities (no leakage) and validation probabilities."""
    folds = StratifiedKFold(5, shuffle=True, random_state=42)
    oof = cross_val_predict(estimator, train_x, train_y, cv=folds, method='predict_proba')
    return oof, estimator.fit(train_x, train_y).predict_proba(val_x)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--keep-external', action='store_true', help='train with the ama_ rows too')
    parser.add_argument('--fast', action='store_true', help='skip the two large encoders (for CPU)')
    args = parser.parse_args()
    encoders = {'BAAI/bge-small-en-v1.5': ''} if args.fast else ENCODERS
    suffix = '_fast' if args.fast else ''

    data = pd.read_csv('data/commmnet_24k.csv').merge(
        pd.read_csv('data/commmnet_24k_split.csv')[['comment_id', 'split']], on='comment_id')
    train = data[data.split == 'train']
    if not args.keep_external:
        train = train[train.comment_id.str.startswith('yt_')]
    val = data[data.split == 'validation']
    y, y_val = train.sentiment.to_numpy(), val.sentiment.to_numpy()
    n = len(train)
    texts = [clean(t) for t in [*train.comment, *val.comment]]
    print(f'train={n:,} validation={len(val):,} device={DEVICE}')

    agree = None  # rows where original and Codex labels match; reporting only, never training
    try:
        raw = subprocess.check_output(['git', 'show', 'origin/label-fix:annotation/labels/llm_labels.csv'])
        codex = val.comment_id.map(pd.read_csv(io.BytesIO(raw)).set_index('comment_id').llm_label)
        agree = (codex.to_numpy() == y_val)
    except Exception as error:
        print('Skipping agreed-rows column:', error)

    results = []

    def report(name, pred):
        row = {'model': name, 'accuracy': np.mean(pred == y_val),
               'macro_f1': f1_score(y_val, pred, average='macro'),
               'negative_recall': recall_score(y_val, pred, labels=['Negative'], average='macro')}
        if agree is not None:
            row['accuracy_agreed_rows'] = np.mean(pred[agree] == y_val[agree])
        results.append(row)
        OUT.mkdir(parents=True, exist_ok=True)  # save after every step, so stopping keeps results
        pd.DataFrame(results).to_csv(OUT / f'comparison{suffix}.csv', index=False)
        print(f"{name:55s} accuracy={row['accuracy']:.4f}", flush=True)

    names = np.array(LABELS)
    features_train, features_val = [], []

    def add(train_p, val_p):
        features_train.append(np.log(np.clip(train_p, 1e-6, 1)))
        features_val.append(np.log(np.clip(val_p, 1e-6, 1)))

    # 1. TF-IDF baseline (lowercased, contractions expanded, as in the repo)
    lowered = [contractions.fix(t).lower() for t in texts]
    tfidf = make_pipeline(make_union(
        TfidfVectorizer(tokenizer=str.split, token_pattern=None, ngram_range=(1, 2), min_df=2, sublinear_tf=True),
        TfidfVectorizer(analyzer='char_wb', ngram_range=(2, 5), min_df=2, sublinear_tf=True)),
        LogisticRegression(C=4, max_iter=3000))
    train_p, val_p = head(tfidf, lowered[:n], y, lowered[n:])
    add(train_p, val_p)
    report('TF-IDF + logistic regression', names[val_p.argmax(1)])

    # 2. Ready-made models, used as they are
    sentiment = classify(SENTIMENT, [re.sub(r'@\w+', '@user', t) for t in texts], sentiment=True)
    add(sentiment[:n], sentiment[n:])
    report(f'{SENTIMENT} (no training)', names[sentiment[n:].argmax(1)])
    emotion = classify(EMOTION, texts, sentiment=False)
    add(emotion[:n], emotion[n:])

    # 3. Frozen encoders + logistic regression
    for name, prefix in encoders.items():
        x = embed(name, prefix, texts)
        lr = GridSearchCV(LogisticRegression(max_iter=3000), {'C': [1, 4, 16]}, cv=3)
        train_p, val_p = head(lr, x[:n], y, x[n:])
        add(train_p, val_p)
        report(f'{name} + logistic regression', names[val_p.argmax(1)])

    # 4. Combine everything
    final = make_pipeline(StandardScaler(),
                          GridSearchCV(LogisticRegression(max_iter=5000), {'C': [0.01, 0.1, 1]}, cv=5))
    final.fit(np.hstack(features_train), y)
    probs = final.predict_proba(np.hstack(features_val))
    pred = names[probs.argmax(1)]
    report('COMBINED (all of the above)', pred)

    table = pd.DataFrame(results)
    val[['comment_id', 'comment', 'sentiment']].assign(predicted=pred, confidence=probs.max(1)).to_csv(
        OUT / f'validation_predictions{suffix}.csv', index=False)
    print('\n' + table.to_string(index=False, float_format='%.4f'))
    print(f'\nSaved to {OUT}/')


if __name__ == '__main__':
    main()
