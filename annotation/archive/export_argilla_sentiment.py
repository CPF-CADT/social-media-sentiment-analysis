"""Export Argilla human labels and compare them with predictions/source labels."""
from pathlib import Path
import ast
import pandas as pd
import argilla as rg

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results/argilla_labeling"
DATASET_NAME = "youtube-sentiment-bge-base-review"
VALID = {"Negative", "Neutral", "Positive"}


def one_label(value):
    if isinstance(value, list):
        return value[0] if len(value) == 1 else None
    if isinstance(value, str):
        text = value.strip()
        if text.startswith("["):
            try:
                parsed = ast.literal_eval(text)
                return parsed[0] if isinstance(parsed, list) and len(parsed) == 1 else None
            except (ValueError, SyntaxError):
                pass
        return text or None
    return None


def main():
    rg.init()
    frame = rg.load(name=DATASET_NAME).to_pandas()
    if "annotation" not in frame.columns:
        raise ValueError(f"Expected Argilla annotation column; received {list(frame.columns)}")
    id_column = "id" if "id" in frame.columns else "metadata.comment_id"
    if id_column not in frame.columns:
        raise ValueError(f"Could not find record ID in columns: {list(frame.columns)}")
    labels = pd.DataFrame({"comment_id": frame[id_column].astype(str), "sentiment": frame.annotation.map(one_label)})
    labels = labels[labels.sentiment.isin(VALID)].copy()
    if labels.comment_id.duplicated().any():
        raise ValueError("Argilla export contains duplicate record IDs.")
    OUT.mkdir(parents=True, exist_ok=True)
    labels.to_csv(OUT / "argilla_reviewed_labels.csv", index=False, encoding="utf-8")

    predictions = pd.read_csv(OUT / "argilla_predictions.csv", dtype="string", keep_default_na=False)
    source = pd.read_csv(OUT / "source_label_reference.csv", dtype="string", keep_default_na=False)
    comparison = labels.merge(predictions[["comment_id", "prediction", "confidence", "split"]], on="comment_id", validate="one_to_one")
    comparison = comparison.merge(source[["comment_id", "source_sentiment"]], on="comment_id", validate="one_to_one")
    comparison["matches_model"] = comparison.sentiment.eq(comparison.prediction)
    comparison["matches_source_label"] = comparison.sentiment.eq(comparison.source_sentiment)
    comparison.to_csv(OUT / "argilla_label_comparison.csv", index=False, encoding="utf-8")
    print(f"Exported {len(labels):,} human labels to {OUT / 'argilla_reviewed_labels.csv'}")
    print(f"Human labels agreeing with model: {comparison.matches_model.mean():.1%}")
    print(f"Human labels agreeing with source labels: {comparison.matches_source_label.mean():.1%}")
    print(f"Comparison: {OUT / 'argilla_label_comparison.csv'}")


if __name__ == "__main__":
    main()
