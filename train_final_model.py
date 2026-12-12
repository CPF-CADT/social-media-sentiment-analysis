#!/usr/bin/env python3
"""Train the final from-scratch sentiment model and save it for the app.

Same model and data choices as scratch_sentiment.py (original labels, emojis kept, external
AmaanP314 rows dropped, NB-SVM + TF-IDF LR ensemble). Trains on the TRAIN split only, picks the
confident-mode cutoff on VALIDATION, scores TEST once, then saves models/sentiment_model.joblib.

    python3 train_final_model.py
    python3 train_final_model.py --no-lexicon
"""
import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, classification_report, f1_score

from utils.sentiment_model import LABELS, SentimentModel, clean


def load_splits(data_path, split_path):
    data = pd.read_csv(data_path, dtype=str, keep_default_na=False)
    split = pd.read_csv(split_path, dtype={"comment_id": str})
    df = data.merge(split[["comment_id", "split"]], on="comment_id", validate="one_to_one")
    df = df[df.comment_id.str.startswith("yt_")].copy()
    df["raw"] = df.comment.astype(str)
    df["text"] = df.raw.map(clean)
    df["y"] = df.sentiment.str.strip().str.capitalize().map({n: i for i, n in enumerate(LABELS)})
    df = df[(df.text != "") & df.y.notna()]
    conflicts = df.groupby("text").y.nunique()
    df = df[~df.text.isin(conflicts[conflicts > 1].index)].drop_duplicates("text")
    df["y"] = df.y.astype(int)
    return [df[df.split == s].reset_index(drop=True) for s in ("train", "validation", "test")]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--data", default="data/commmnet_24k.csv")
    p.add_argument("--split", default="data/commmnet_24k_split.csv")
    p.add_argument("--out", default="models/sentiment_model.joblib")
    p.add_argument("--confidence_target", type=float, default=0.87)
    p.add_argument("--no-lexicon", dest="lexicon", action="store_false")
    args = p.parse_args()

    train, val, test = load_splits(args.data, args.split)
    print(f"train={len(train):,} validation={len(val):,} test={len(test):,}")
    model = SentimentModel(lexicon=args.lexicon).fit(train.raw, train.y)

    # Confident-mode cutoff: chosen on validation only.
    val_proba = model.predict_proba(val.raw)
    model.threshold = 0.99
    for cut in np.arange(0.50, 0.99, 0.005):
        keep = val_proba.max(1) >= cut
        if keep.any() and accuracy_score(val.y[keep], val_proba[keep].argmax(1)) >= args.confidence_target:
            model.threshold = float(round(cut, 3))
            break

    test_proba = model.predict_proba(test.raw)
    pred = test_proba.argmax(1)
    keep = test_proba.max(1) >= model.threshold
    metrics = {
        "test_accuracy": round(accuracy_score(test.y, pred), 4),
        "test_macro_f1": round(f1_score(test.y, pred, average="macro"), 4),
        "confidence_threshold": model.threshold,
        "confident_accuracy": round(accuracy_score(test.y[keep], pred[keep]), 4),
        "confident_coverage": round(float(keep.mean()), 4),
        "train_rows": len(train), "test_rows": len(test),
    }
    print(classification_report(test.y, pred, target_names=LABELS, digits=4))
    print(json.dumps(metrics, indent=2))

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    model.metrics = metrics
    model.save(out)
    out.with_suffix(".metrics.json").write_text(json.dumps(metrics, indent=2))
    print(f"Saved {out} ({out.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
