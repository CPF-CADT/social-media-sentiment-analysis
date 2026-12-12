"""Validate a blind annotation output against its input chunk."""

import argparse
import csv
from pathlib import Path


def read_csv(path, fields):
    with path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle, strict=True)
        if reader.fieldnames != fields:
            raise ValueError(f"{path}: expected columns {fields}")
        rows = list(reader)
    if any(None in row or None in row.values() for row in rows):
        raise ValueError(f"{path}: malformed row")
    return rows


def validate(input_path, output_path):
    source = read_csv(input_path, ["label_id", "comment"])
    output = read_csv(output_path, ["label_id", "label", "confidence"])
    expected = {row["label_id"] for row in source}
    actual = {row["label_id"] for row in output}
    if not expected or "" in expected or len(expected) != len(source):
        raise ValueError("Input must contain distinct, nonempty IDs.")
    if len(actual) != len(output) or actual != expected:
        raise ValueError("Output must contain every input ID exactly once.")
    for row in output:
        if row["label"] not in {"Negative", "Neutral", "Positive"}:
            raise ValueError(f"Invalid label for {row['label_id']}")
        if row["confidence"] not in {"high", "medium", "low"}:
            raise ValueError(f"Invalid confidence for {row['label_id']}")
    return len(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    try:
        count = validate(args.input, args.output)
    except (OSError, ValueError, csv.Error) as error:
        parser.exit(1, f"{error}\n")
    print(f"Validated {count} labels in {args.output.name}.")


if __name__ == "__main__":
    main()
