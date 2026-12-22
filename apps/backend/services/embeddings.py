import re
from functools import lru_cache
from threading import Lock

from apps.backend.config import DATA_DIR, MODELS_DIR
from apps.backend.services.models import prepare_text

_training_lock = Lock()


def tokenize(text):
    return re.findall(r"[a-z]+(?:'[a-z]+)?|[!?]", text)


def training_tokens():
    import pandas as pd
    from sklearn.model_selection import train_test_split

    columns = ["comment_id", "comment", "sentiment"]
    data = pd.read_csv(DATA_DIR / "comments_clean.csv", usecols=columns).dropna()
    train_validation, _ = train_test_split(
        data, test_size=0.10, random_state=42, stratify=data["sentiment"]
    )
    train, _ = train_test_split(
        train_validation,
        test_size=0.10 / 0.90,
        random_state=42,
        stratify=train_validation["sentiment"],
    )
    return [tokenize(prepare_text(text).lower()) for text in train["comment"]]


@lru_cache(maxsize=2)
def embedding(family):
    if family == "word2vec":
        from joblib import load

        return load(MODELS_DIR / "word2vec_vectors.joblib")

    from gensim.models import FastText

    # Match the FastText notebook's training split and embedding parameters.
    return FastText(
        training_tokens(), vector_size=200, window=5, min_count=1, sg=1,
        negative=10, epochs=20, seed=42, workers=1,
    ).wv


def transform(family, prepared):
    import numpy as np

    with _training_lock:
        vectors = embedding(family)
    zero = np.zeros(vectors.vector_size, dtype=np.float32)
    rows = [
        np.mean([vectors[word] for word in tokenize(text) if word in vectors] or [zero], axis=0)
        for text in prepared
    ]
    features = np.array(rows, dtype=np.float32)
    return features / np.maximum(np.linalg.norm(features, axis=1, keepdims=True), 1e-9)
