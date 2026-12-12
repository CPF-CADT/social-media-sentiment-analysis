"""Try stronger classifiers on the model outputs that pretrained_test.py already saved.

Run from the repo root, with pretrained_test.py in the same folder, after its full run:
    python better_head.py
Same rules: no LLM, no fine-tuning, emojis deleted, three classes. Validation split only.
"""
import re

import contractions
import numpy as np
import pandas as pd
from sklearn.metrics import f1_score, recall_score
from sklearn.model_selection import GridSearchCV
from sklearn.neural_network import MLPClassifier
from sklearn.svm import SVC
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline, make_union
from sklearn.preprocessing import StandardScaler

import pretrained_test as base

data = pd.read_csv('data/commmnet_24k.csv').merge(
    pd.read_csv('data/commmnet_24k_split.csv')[['comment_id', 'split']], on='comment_id')
train = data[(data.split == 'train') & data.comment_id.str.startswith('yt_')]
val = data[data.split == 'validation']
y, y_val, n = train.sentiment.to_numpy(), val.sentiment.to_numpy(), len(train)
texts = [base.clean(t) for t in [*train.comment, *val.comment]]  # same texts, so saved outputs are reused

agree = None
try:
    import io, subprocess
    raw = subprocess.check_output(['git', 'show', 'origin/label-fix:annotation/labels/llm_labels.csv'])
    agree = val.comment_id.map(pd.read_csv(io.BytesIO(raw)).set_index('comment_id').llm_label).to_numpy() == y_val
except Exception as error:
    print('Skipping agreed/disputed columns:', error)

# features: every encoder's embeddings + the ready-made models' scores + TF-IDF scores
parts = [base.embed(name, prefix, texts) for name, prefix in base.ENCODERS.items()]
sentiment = base.classify(base.SENTIMENT, [re.sub(r'@\w+', '@user', t) for t in texts], sentiment=True)
emotion = base.classify(base.EMOTION, texts, sentiment=False)
lowered = [contractions.fix(t).lower() for t in texts]
tfidf = make_pipeline(make_union(
    TfidfVectorizer(tokenizer=str.split, token_pattern=None, ngram_range=(1, 2), min_df=2, sublinear_tf=True),
    TfidfVectorizer(analyzer='char_wb', ngram_range=(2, 5), min_df=2, sublinear_tf=True)),
    LogisticRegression(C=4, max_iter=3000))
print('TF-IDF scores ...', flush=True)
tfidf_scores = np.vstack(base.head(tfidf, lowered[:n], y, lowered[n:]))
parts += [np.log(np.clip(p, 1e-6, 1)) for p in (sentiment, emotion, tfidf_scores)]
x = np.hstack(parts).astype(np.float32)
scaler = StandardScaler().fit(x[:n])
x_train, x_val = scaler.transform(x[:n]), scaler.transform(x[n:])

results = []


def report(name, pred):
    row = {'head': name, 'accuracy': np.mean(pred == y_val),
           'macro_f1': f1_score(y_val, pred, average='macro'),
           'negative_recall': recall_score(y_val, pred, labels=['Negative'], average='macro')}
    if agree is not None:
        row['agreed_rows'] = np.mean(pred[agree] == y_val[agree])
        row['disputed_rows'] = np.mean(pred[~agree] == y_val[~agree])
    results.append(row)
    base.OUT.mkdir(parents=True, exist_ok=True)
    pd.DataFrame(results).to_csv(base.OUT / 'comparison_heads.csv', index=False)
    print(f"{name:35s} accuracy={row['accuracy']:.4f}", flush=True)


print('1/3 logistic regression ...', flush=True)
lr = GridSearchCV(LogisticRegression(max_iter=3000), {'C': [0.0003, 0.001, 0.003, 0.01]}, cv=3).fit(x_train, y)
lr_p = lr.predict_proba(x_val)
report('logistic regression', lr.classes_[lr_p.argmax(1)])

print('2/3 small neural network ...', flush=True)
nets = [MLPClassifier((256,), alpha=1.0, batch_size=128, early_stopping=True, random_state=s).fit(x_train, y)
        for s in (1, 2, 3)]
net_p = np.mean([m.predict_proba(x_val) for m in nets], axis=0)
report('neural network (average of 3)', nets[0].classes_[net_p.argmax(1)])
report('logistic regression + network', lr.classes_[(lr_p + net_p).argmax(1)])

print('3/3 SVM (slowest, no progress bar) ...', flush=True)
report('SVM, RBF kernel', SVC(C=3, cache_size=1000).fit(x_train, y).predict(x_val))

print('\n' + pd.DataFrame(results).to_string(index=False, float_format='%.4f'))
