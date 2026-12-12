"""Prepare blind Argilla sentiment records from the selected held-out BGE-SVM."""
from pathlib import Path
import argparse
import sys
import joblib
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT_DIR = ROOT / "results/argilla_labeling"
LABELS = {0: "Negative", 1: "Neutral", 2: "Positive"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--all-comments", action="store_true", help="Include training rows too (in-sample predictions can be overconfident).")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    args = parser.parse_args()
    model_path = ROOT / "results/svm_final_comparison/bge_base_linear_svm.joblib"
    splits_path = ROOT / "results/svm_final_comparison/argilla_split_assignments.csv"
    raw_path = ROOT / "data/comments.csv"
    for path in (model_path, splits_path, raw_path):
        if not path.exists():
            raise FileNotFoundError(f"{path} is missing. Run the BGE-SVM training notebook first.")

    comments = pd.read_csv(raw_path, dtype="string", keep_default_na=False)
    required = {"comment_id", "comment", "sentiment"}
    if not required.issubset(comments.columns):
        raise ValueError(f"comments.csv must contain {sorted(required)}")
    splits = pd.read_csv(splits_path, dtype="string", keep_default_na=False)
    if list(splits.columns) != ["comment_id", "split"] or splits.comment_id.eq("").any() or splits.comment_id.duplicated().any():
        raise ValueError("Split file must have unique comment_id,split rows.")
    if not set(splits.split).issubset({"train", "validation", "test"}):
        raise ValueError("Unexpected split name in saved split assignments.")
    if comments.comment_id.eq("").any() or comments.comment_id.duplicated().any():
        raise ValueError("comments.csv must have non-empty unique comment IDs.")

    data = comments.merge(splits, on="comment_id", how="inner", validate="one_to_one")
    if len(data) != len(splits):
        raise ValueError("Some saved split IDs are missing from comments.csv.")
    if not args.all_comments:
        data = data[data.split.isin(["validation", "test"])].copy()
    if data.empty:
        raise ValueError("No comments selected for labeling.")

    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    model = joblib.load(model_path)
    probabilities = model.predict_proba(data.comment.astype(str).tolist())
    classes = list(model.named_steps["classifier"].classes_)
    if probabilities.shape != (len(data), len(classes)):
        raise ValueError("Model probability output has an unexpected shape.")
    class_columns = {LABELS[int(code)]: probabilities[:, index] for index, code in enumerate(classes)}
    for label in LABELS.values():
        if label not in class_columns:
            raise ValueError(f"The saved model is missing class {label}.")
    score_frame = pd.DataFrame(class_columns, index=data.index)
    prediction = score_frame.idxmax(axis=1)
    output = pd.DataFrame({
        "comment_id": data.comment_id.astype(str),
        "comment": data.comment.astype(str),
        "split": data.split.astype(str),
        "prediction": prediction,
        "negative_score": score_frame["Negative"].to_numpy(),
        "neutral_score": score_frame["Neutral"].to_numpy(),
        "positive_score": score_frame["Positive"].to_numpy(),
        "confidence": score_frame.max(axis=1).to_numpy(),
    })
    # Keep existing labels in a separate local reference file; never upload them as Argilla metadata.
    reference = pd.DataFrame({
        "comment_id": data.comment_id.astype(str),
        "source_sentiment": data.sentiment.astype(str),
        "split": data.split.astype(str),
    })
    args.output_dir.mkdir(parents=True, exist_ok=True)
    output.to_csv(args.output_dir / "argilla_predictions.csv", index=False, encoding="utf-8")
    reference.to_csv(args.output_dir / "source_label_reference.csv", index=False, encoding="utf-8")
    print(f"Prepared {len(output):,} blind predictions ({', '.join(sorted(data.split.unique()))}).")
    print(f"Prediction file: {args.output_dir / 'argilla_predictions.csv'}")
    print(f"Private source-label reference: {args.output_dir / 'source_label_reference.csv'}")


if __name__ == "__main__":
    main()
