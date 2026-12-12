"""Upload prepared predictions to Argilla 1.1.0; source labels are never uploaded."""
from pathlib import Path
import pandas as pd
import argilla as rg

ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / "results/argilla_labeling/argilla_predictions.csv"
DATASET_NAME = "youtube-sentiment-bge-base-review"
LABEL_COLUMNS = {"Negative": "negative_score", "Neutral": "neutral_score", "Positive": "positive_score"}


def main():
    if not INPUT.exists():
        raise FileNotFoundError(f"{INPUT} is missing. Run prepare_argilla_sentiment.py first.")
    df = pd.read_csv(INPUT, dtype={"comment_id": str, "comment": str, "split": str})
    required = {"comment_id", "comment", "split", *LABEL_COLUMNS.values()}
    if not required.issubset(df.columns) or df.comment_id.duplicated().any():
        raise ValueError("Prediction CSV has missing columns or duplicate IDs.")
    rg.init()  # Uses ARGILLA_API_URL, ARGILLA_API_KEY, and ARGILLA_WORKSPACE if set.
    records = []
    for row in df.itertuples(index=False):
        prediction = [(label, float(getattr(row, column))) for label, column in LABEL_COLUMNS.items()]
        records.append(rg.TextClassificationRecord(
            text=row.comment,
            prediction=prediction,
            prediction_agent="BGE-base + calibrated LinearSVC (C=1.0)",
            id=str(row.comment_id),
            metadata={"comment_id": str(row.comment_id), "split": row.split},
        ))
    rg.log(records=records, name=DATASET_NAME, tags={
        "task": "sentiment-analysis", "family": "text-classification",
        "model": "bge-base-linear-svm", "phase": "human-label-review",
    })
    print(f"Uploaded {len(records):,} records to Argilla dataset '{DATASET_NAME}'.")


if __name__ == "__main__":
    main()
