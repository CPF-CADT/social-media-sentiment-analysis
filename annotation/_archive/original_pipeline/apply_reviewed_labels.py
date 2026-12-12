"""Apply reviewed sentiment labels by comment ID and save a new dataset CSV."""

import argparse
import csv
import os
import tempfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATASET = ROOT / "data/commmnet_24k.csv"
REVIEW_DIR = ROOT / "results/svm_final_comparison/data"
DEFAULT_REVIEW_CSVS = (
    REVIEW_DIR / "reviewed_01.csv",
    REVIEW_DIR / "reviewed_02.csv",
    REVIEW_DIR / "reviewed_03.csv",
)
LABELS = {label.casefold(): label for label in ("Negative", "Neutral", "Positive")}


def load_reviews(paths, expected_batches=None):
    reviews = {}
    for index, path in enumerate(paths, start=1):
        batch_reviews = {}
        with path.open(encoding="utf-8-sig", newline="") as source:
            reader = csv.DictReader(source)
            if reader.fieldnames not in (["comment_id", "label"], ["comment_id", "sentiment"]):
                raise ValueError(f"{path}: expected comment_id,label or comment_id,sentiment")
            label_column = reader.fieldnames[1]
            for row in reader:
                location = f"{path}:{reader.line_num}"
                comment_id = (row["comment_id"] or "").strip()
                label = (row[label_column] or "").strip().casefold()
                if None in row or not comment_id or label not in LABELS:
                    raise ValueError(f"{location}: expected a comment ID and a valid sentiment label")
                if comment_id in batch_reviews:
                    raise ValueError(f"{location}: repeated review for {comment_id}")
                batch_reviews[comment_id] = LABELS[label]
        if expected_batches is not None:
            expected_path = expected_batches / f"review_batch_{index:02d}.csv"
            with expected_path.open(encoding="utf-8-sig", newline="") as source:
                expected_ids = {row["comment_id"] for row in csv.DictReader(source)}
            missing = expected_ids - batch_reviews.keys()
            unexpected = batch_reviews.keys() - expected_ids
            if missing or unexpected:
                raise ValueError(
                    f"{path.name} does not match {expected_path.name}: "
                    f"{len(missing)} missing IDs, {len(unexpected)} unexpected IDs."
                )
        duplicate_ids = reviews.keys() & batch_reviews.keys()
        if duplicate_ids:
            raise ValueError(f"{path}: repeated review for {min(duplicate_ids)}")
        reviews.update(batch_reviews)
    if not reviews:
        raise ValueError("No reviewed labels found.")
    return reviews


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "review_csvs", nargs="*", type=Path, default=DEFAULT_REVIEW_CSVS,
        help="Override the three default reviewed CSVs in results/svm_final_comparison/data",
    )
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--output", type=Path, help="New CSV path (default: dataset name plus _reviewed)")
    args = parser.parse_args()
    output = args.output or args.dataset.with_name(f"{args.dataset.stem}_reviewed.csv")

    try:
        expected_batches = REVIEW_DIR if args.review_csvs == DEFAULT_REVIEW_CSVS else None
        reviews = load_reviews(args.review_csvs, expected_batches)
        with args.dataset.open(encoding="utf-8-sig", newline="") as source:
            reader = csv.DictReader(source)
            columns = reader.fieldnames
            if not columns or not {"comment_id", "comment", "sentiment"}.issubset(columns):
                raise ValueError("Dataset must have comment_id, comment, and sentiment columns.")
            rows = list(reader)

        dataset_ids = {row["comment_id"] for row in rows}
        if not all(dataset_ids) or len(dataset_ids) != len(rows):
            raise ValueError("Dataset IDs must be present and unique.")
        unknown_ids = reviews.keys() - dataset_ids
        if unknown_ids:
            examples = ", ".join(sorted(unknown_ids)[:5])
            raise ValueError(f"{len(unknown_ids)} review IDs are missing from the dataset: {examples}")

        changed = 0
        for row in rows:
            label = reviews.get(row["comment_id"], row["sentiment"])
            changed += label != row["sentiment"]
            row["sentiment"] = label

        # Publish the completed CSV without overwriting an existing dataset or review.
        with tempfile.TemporaryDirectory(dir=output.parent) as temporary_dir:
            temporary_path = Path(temporary_dir) / output.name
            with temporary_path.open("w", encoding="utf-8-sig", newline="") as destination:
                writer = csv.DictWriter(destination, fieldnames=columns)
                writer.writeheader()
                writer.writerows(rows)
            os.link(temporary_path, output)
    except (OSError, ValueError, csv.Error) as error:
        parser.error(str(error))

    print(f"{len(reviews):,} reviewed; {changed:,} changed; {len(rows):,} total comments.")
    print(f"Saved to {output}")


if __name__ == "__main__":
    main()
