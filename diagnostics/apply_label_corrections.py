#!/usr/bin/env python3
"""Apply consolidated sentiment corrections to a dataset by comment_id."""

import argparse
import csv
import os
import shutil
import tempfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATASET = ROOT / "data" / "commmnet.csv"
DEFAULT_CORRECTIONS = ROOT / "data" / "label" / "correct" / "correct.csv"
ALLOWED_SENTIMENTS = {"Negative", "Neutral", "Positive"}


def read_csv(path: Path, expected_columns: list[str]) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        if reader.fieldnames != expected_columns:
            expected = ",".join(expected_columns)
            actual = ",".join(reader.fieldnames or [])
            raise ValueError(f"{path}: expected columns {expected}; found {actual}")
        return list(reader)


def load_corrections(path: Path) -> dict[str, str]:
    rows = read_csv(path, ["comment_id", "sentiment"])
    corrections: dict[str, str] = {}

    for line_number, row in enumerate(rows, start=2):
        comment_id = (row["comment_id"] or "").strip()
        sentiment = (row["sentiment"] or "").strip().title()

        if not comment_id:
            raise ValueError(f"{path}:{line_number}: blank comment_id")
        if sentiment not in ALLOWED_SENTIMENTS:
            raise ValueError(
                f"{path}:{line_number}: invalid sentiment {sentiment!r}"
            )
        if comment_id in corrections:
            raise ValueError(f"{path}:{line_number}: duplicate ID {comment_id}")

        corrections[comment_id] = sentiment

    return corrections


def write_csv_atomic(
    output: Path, fieldnames: list[str], rows: list[dict[str, str]]
) -> None:
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = None

    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8-sig",
            newline="",
            dir=output.parent,
            prefix=f".{output.name}.",
            suffix=".tmp",
            delete=False,
        ) as destination:
            temporary_path = Path(destination.name)
            writer = csv.DictWriter(
                destination, fieldnames=fieldnames, lineterminator="\n"
            )
            writer.writeheader()
            writer.writerows(rows)

        os.replace(temporary_path, output)
    finally:
        if temporary_path is not None and temporary_path.exists():
            temporary_path.unlink()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--corrections", type=Path, default=DEFAULT_CORRECTIONS)
    parser.add_argument(
        "--output",
        type=Path,
        help="Write to another CSV instead of updating the dataset in place.",
    )
    parser.add_argument(
        "--no-backup",
        action="store_true",
        help="Do not create a .bak file when updating the dataset in place.",
    )
    args = parser.parse_args()

    dataset = args.dataset.resolve()
    corrections_path = args.corrections.resolve()
    output = args.output.resolve() if args.output else dataset

    if not dataset.is_file():
        parser.error(f"dataset not found: {dataset}")
    if not corrections_path.is_file():
        parser.error(f"corrections file not found: {corrections_path}")

    try:
        corrections = load_corrections(corrections_path)
        rows = read_csv(dataset, ["comment_id", "comment", "sentiment"])

        dataset_ids = [row["comment_id"] for row in rows]
        if not all(dataset_ids):
            raise ValueError("dataset contains a blank comment_id")
        if len(dataset_ids) != len(set(dataset_ids)):
            raise ValueError("dataset contains duplicate comment IDs")

        unknown_ids = corrections.keys() - set(dataset_ids)
        if unknown_ids:
            examples = ", ".join(sorted(unknown_ids)[:10])
            raise ValueError(
                f"{len(unknown_ids)} correction IDs are absent from the dataset: "
                f"{examples}"
            )

        changed = 0
        for row in rows:
            corrected_sentiment = corrections.get(row["comment_id"])
            if corrected_sentiment and corrected_sentiment != row["sentiment"]:
                row["sentiment"] = corrected_sentiment
                changed += 1

        in_place = output == dataset
        backup = dataset.with_suffix(dataset.suffix + ".bak")
        if in_place and not args.no_backup:
            if backup.exists():
                raise FileExistsError(
                    f"backup already exists: {backup}; move or remove it before rerunning"
                )
            shutil.copy2(dataset, backup)

        write_csv_atomic(output, ["comment_id", "comment", "sentiment"], rows)

        # Report success only after verifying the saved result.
        saved_rows = read_csv(output, ["comment_id", "comment", "sentiment"])
        saved_labels = {row["comment_id"]: row["sentiment"] for row in saved_rows}
        mismatches = {
            comment_id: sentiment
            for comment_id, sentiment in corrections.items()
            if saved_labels.get(comment_id) != sentiment
        }
        if len(saved_rows) != len(rows) or mismatches:
            raise RuntimeError("saved dataset failed verification")
    except (OSError, ValueError, csv.Error, RuntimeError) as error:
        parser.error(str(error))

    print(f"Dataset rows: {len(rows):,}")
    print(f"Corrections read: {len(corrections):,}")
    print(f"Labels changed: {changed:,}")
    print(f"Updated dataset: {output}")
    if in_place and not args.no_backup:
        print(f"Backup: {backup}")


if __name__ == "__main__":
    main()
