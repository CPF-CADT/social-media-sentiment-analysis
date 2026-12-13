import hashlib
import html
import re
import unicodedata
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
import torch
from sentence_transformers import SentenceTransformer
from sklearn.metrics import accuracy_score, f1_score, recall_score
from sklearn.model_selection import GridSearchCV, train_test_split
from sklearn.svm import SVC
import time
from sklearn.model_selection import ParameterGrid, cross_val_score

ENCODERS = {
    # Faster than e5-large-v2. Use "intfloat/e5-small-v2" for even more speed,
    # or "intfloat/e5-large-v2" to go back to the original model.
    "intfloat/e5-base-v2": "query: ",
    "intfloat/e5-small-v2": "query: ",
}

LABELS = ["Negative", "Neutral", "Positive"]
OUT = Path("results/pretrained_test")
DEVICE = "mps" if torch.backends.mps.is_available() else "cpu"
MAX_LENGTH = 128  # Longer comments are cut off. Original value: 256.
BATCH_SIZE = 32  # Keep peak memory modest on base-memory Apple Silicon Macs.

warnings.filterwarnings("ignore", category=FutureWarning)


def clean(text):
    text = unicodedata.normalize("NFKC", html.unescape(str(text)))
    text = text.replace("’", "'").replace("‘", "'")
    text = re.sub(r"https?://\S+|www\.\S+", " ", text)
    text = re.sub(r"\b(?:\d+:)?\d{1,2}:\d{2}\b", " ", text)
    text = re.sub(r"</?[A-Za-z][^>]*>", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def load_data():
    data = pd.read_csv("data/comments_clean.csv")
    required = {"comment_id", "comment", "sentiment"}
    if not required.issubset(data.columns):
        raise ValueError(f"comments_clean.csv must contain columns: {sorted(required)}")
    if not data["comment_id"].is_unique:
        raise ValueError("Duplicate IDs in comments_clean.csv")
    if not data["sentiment"].isin(LABELS).all():
        raise ValueError("Unexpected sentiment labels in comments_clean.csv")

    train_ids, remaining_ids = train_test_split(
        data.index, test_size=0.2, random_state=42, stratify=data["sentiment"]
    )
    train = data.loc[train_ids].copy()
    validation, _test = train_test_split(
        data.loc[remaining_ids],
        test_size=0.5,
        random_state=42,
        stratify=data.loc[remaining_ids, "sentiment"],
    )
    train["clean_text"] = train["comment"].fillna("").map(clean)
    validation["clean_text"] = validation["comment"].fillna("").map(clean)
    return train, validation


def embed(name, prefix, texts):
    key_text = name + prefix + str(MAX_LENGTH) + "\0".join(texts)
    key = hashlib.sha1(key_text.encode()).hexdigest()[:16]
    path = OUT / "cache" / f"{key}.npy"
    if path.exists():
        print(f"Using cached embeddings: {name}")
        return np.load(path)

    print(f"Embedding {len(texts):,} comments with {name} on {DEVICE} ...")
    model = SentenceTransformer(name, device=DEVICE)
    model.max_seq_length = MAX_LENGTH
    vectors = model.encode(
        [prefix + text for text in texts],
        batch_size=BATCH_SIZE,
        normalize_embeddings=True,
        show_progress_bar=True,
        convert_to_numpy=True,
    ).astype(np.float32, copy=False)
    path.parent.mkdir(parents=True, exist_ok=True)
    np.save(path, vectors)
    return vectors


def main():
    train, validation = load_data()
    counts = train["sentiment"].value_counts()
    if len(counts) != len(LABELS) or counts.min() < 3:
        raise ValueError("Each sentiment class needs at least 3 training examples.")

    print(f"Train={len(train):,} Validation={len(validation):,} Device={DEVICE}")
    y = train["sentiment"].to_numpy()
    y_val = validation["sentiment"].to_numpy()
    texts = (
        pd.concat([train["clean_text"], validation["clean_text"]], ignore_index=True)
        .astype(str)
        .tolist()
    )
    n_train = len(train)
    results = []

    for name, prefix in ENCODERS.items():
        embeddings = embed(name, prefix, texts)
        x_train, x_val = embeddings[:n_train], embeddings[n_train:]

        print("Searching SVM settings ...")
        candidates = list(ParameterGrid({"C": [0.1, 1, 10], "kernel": ["linear", "rbf"]}))
        best_score, best_params = -1, None

        for i, params in enumerate(candidates, 1):
            print(f"[{i}/{len(candidates)}] training {params} ...", flush=True)
            start = time.time()
            score = cross_val_score(
                SVC(cache_size=500, **params), x_train, y,
                cv=3, scoring="f1_macro", n_jobs=3,
            ).mean()
            print(f"    macro_f1={score:.4f}  ({(time.time() - start) / 60:.1f} min)", flush=True)
            if score > best_score:
                best_score, best_params = score, params

        print("Training final SVM ...")
        model = SVC(
            probability=True, random_state=42, cache_size=1000, **search.best_params_
        )
        model.fit(x_train, y)
        predictions = model.predict(x_val)

        row = {
            "model": f"{name} + SVM",
            "best_params": search.best_params_,
            "accuracy": accuracy_score(y_val, predictions),
            "macro_f1": f1_score(y_val, predictions, average="macro"),
            "negative_recall": recall_score(
                y_val,
                predictions,
                labels=["Negative"],
                average="macro",
                zero_division=0,
            ),
        }
        results.append(row)
        OUT.mkdir(parents=True, exist_ok=True)
        pd.DataFrame(results).to_csv(OUT / "comparison.csv", index=False)
        pd.DataFrame(
            {
                "comment_id": validation["comment_id"].to_numpy(),
                "comment": validation["comment"].fillna("").to_numpy(),
                "sentiment": y_val,
                "predicted": predictions,
                "confidence": model.predict_proba(x_val).max(axis=1),
            }
        ).to_csv(OUT / "validation_predictions.csv", index=False)
        print(
            f"{row['model']}: accuracy={row['accuracy']:.4f} "
            f"macro_f1={row['macro_f1']:.4f} params={row['best_params']}"
        )

    print(f"Results saved to: {OUT}/")


if __name__ == "__main__":
    main()
