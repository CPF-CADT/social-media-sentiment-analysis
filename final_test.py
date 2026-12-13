"""Score the final (combined) model on the test split. Run only after all choices are fixed.

Run from the repo root, with pretrained_test.py in the same folder, after its full run:
    python final_test.py
It rebuilds the validated model and checks that the validation score matches.
Only then does it score the test split.
"""
import io, re, subprocess

import contractions
import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix, f1_score, recall_score
from sklearn.model_selection import GridSearchCV
from sklearn.pipeline import make_pipeline, make_union
from sklearn.preprocessing import StandardScaler

import pretrained_test as base

EXPECTED_VALIDATION = 0.8151  # the combined model's score from your full run

data = pd.read_csv('data/commmnet_24k.csv').merge(
    pd.read_csv('data/commmnet_24k_split.csv')[['comment_id', 'split']], on='comment_id')
train = data[(data.split == 'train') & data.comment_id.str.startswith('yt_')]
val = data[data.split == 'validation']
test = data[data.split == 'test']
y, n = train.sentiment.to_numpy(), len(train)
seen_texts = [base.clean(t) for t in [*train.comment, *val.comment]]  # same as before: saved outputs reused
test_texts = [base.clean(t) for t in test.comment]


def model_outputs(texts):
    """Outputs of the pretrained models, in the same order as pretrained_test.py."""
    sentiment = base.classify(base.SENTIMENT, [re.sub(r'@\w+', '@user', t) for t in texts], sentiment=True)
    emotion = base.classify(base.EMOTION, texts, sentiment=False)
    embeddings = [base.embed(name, prefix, texts) for name, prefix in base.ENCODERS.items()]
    return sentiment, emotion, embeddings


def lowered(texts):
    return [contractions.fix(t).lower() for t in texts]


def logp(p):
    return np.log(np.clip(p, 1e-6, 1))


print('Rebuilding the validated model ...', flush=True)
sentiment, emotion, embeddings = model_outputs(seen_texts)
tfidf = make_pipeline(make_union(
    TfidfVectorizer(tokenizer=str.split, token_pattern=None, ngram_range=(1, 2), min_df=2, sublinear_tf=True),
    TfidfVectorizer(analyzer='char_wb', ngram_range=(2, 5), min_df=2, sublinear_tf=True)),
    LogisticRegression(C=4, max_iter=3000))
seen_lowered = lowered(seen_texts)
train_p, val_p = base.head(tfidf, seen_lowered[:n], y, seen_lowered[n:])
features_train = [logp(train_p), logp(sentiment[:n]), logp(emotion[:n])]
features_val = [logp(val_p), logp(sentiment[n:]), logp(emotion[n:])]

heads = []
for x in embeddings:
    head = GridSearchCV(LogisticRegression(max_iter=3000), {'C': [1, 4, 16]}, cv=3)
    train_p, val_p = base.head(head, x[:n], y, x[n:])
    heads.append(head)
    features_train.append(logp(train_p))
    features_val.append(logp(val_p))

final = make_pipeline(StandardScaler(),
                      GridSearchCV(LogisticRegression(max_iter=5000), {'C': [0.01, 0.1, 1]}, cv=5))
final.fit(np.hstack(features_train), y)
val_accuracy = np.mean(final.predict(np.hstack(features_val)) == val.sentiment.to_numpy())
print(f'validation accuracy={val_accuracy:.4f} (expected {EXPECTED_VALIDATION:.4f})')
if abs(val_accuracy - EXPECTED_VALIDATION) > 0.002:
    raise SystemExit('Validation score does not match, so the test split was NOT scored.')

print('Scoring the test split ...', flush=True)
sentiment, emotion, embeddings = model_outputs(test_texts)
features_test = [logp(tfidf.predict_proba(lowered(test_texts))), logp(sentiment), logp(emotion)]
features_test += [logp(head.predict_proba(x)) for head, x in zip(heads, embeddings)]
probs = final.predict_proba(np.hstack(features_test))
classes = final.classes_
pred = classes[probs.argmax(1)]

y_test = test.sentiment.to_numpy()
accuracy = np.mean(pred == y_test)
margin = 1.96 * np.sqrt(accuracy * (1 - accuracy) / len(y_test))
metrics = {'accuracy': accuracy, 'margin_95': margin,
           'macro_f1': f1_score(y_test, pred, average='macro'),
           'negative_recall': recall_score(y_test, pred, labels=['Negative'], average='macro')}
try:
    raw = subprocess.check_output(['git', 'show', 'origin/label-fix:annotation/labels/llm_labels.csv'])
    agree = test.comment_id.map(pd.read_csv(io.BytesIO(raw)).set_index('comment_id').llm_label).to_numpy() == y_test
    metrics['agreed_rows'] = np.mean(pred[agree] == y_test[agree])
    metrics['disputed_rows'] = np.mean(pred[~agree] == y_test[~agree])
except Exception as error:
    print('Skipping agreed/disputed rows:', error)

base.OUT.mkdir(parents=True, exist_ok=True)
pd.DataFrame([metrics]).to_csv(base.OUT / 'final_test.csv', index=False)
test[['comment_id', 'comment', 'sentiment']].assign(predicted=pred, confidence=probs.max(1)).to_csv(
    base.OUT / 'final_test_predictions.csv', index=False)

print(f"\nTEST accuracy={accuracy:.4f} +/- {margin:.4f} on {len(y_test):,} comments")
for name, value in metrics.items():
    print(f'{name:16s} {value:.4f}')
print('\n' + classification_report(y_test, pred, digits=4))
print('Confusion matrix (rows = label, columns = predicted)')
print(pd.DataFrame(confusion_matrix(y_test, pred, labels=classes), index=classes, columns=classes))
