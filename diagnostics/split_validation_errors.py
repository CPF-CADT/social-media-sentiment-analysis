#!/usr/bin/env python3
"""Aggregate validation errors by comment and split them into three review batches."""

import csv
import json
import random
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / "results" / "svm_final_comparison" / "validation_errors.csv"
OUTPUT_DIR = ROOT / "results" / "svm_final_comparison" / "review_batches"
SEED = 42
BATCH_COUNT = 3

REQUIRED_COLUMNS = {
    "representation",
    "comment",
    "actual_label",
    "predicted_label",
    "predicted_confidence",
}
# These are treated as separate model votes. An ensemble is omitted from voting
# because it reuses the base models and is not an independent opinion.
INDEPENDENT_MODELS = {
    "TF-IDF + character n-grams",
    "BGE-base",
}


def main():
    if not INPUT.exists():
        raise FileNotFoundError(f"Input file not found: {INPUT}")

    with INPUT.open("r", encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        missing = REQUIRED_COLUMNS - set(reader.fieldnames or [])
        if missing:
            raise ValueError(f"Missing required CSV columns: {sorted(missing)}")
        source_rows = list(reader)

    # Group repeated model errors for the same text and known label.
    groups = defaultdict(list)
    for row in source_rows:
        key = (row["comment"].strip(), row["actual_label"].strip())
        groups[key].append(row)

    review_rows = []
    for review_id, ((comment, actual_label), rows) in enumerate(groups.items(), start=1):
        predictions = []
        votes = defaultdict(list)
        for row in rows:
            try:
                confidence = float(row["predicted_confidence"])
            except (TypeError, ValueError):
                confidence = None
            item = {
                "model": row["representation"],
                "prediction": row["predicted_label"],
                "confidence": confidence,
            }
            predictions.append(item)
            if row["representation"] in INDEPENDENT_MODELS:
                votes[row["predicted_label"]].append(confidence)

        vote_counts = {label: len(values) for label, values in votes.items()}
        max_votes = max(vote_counts.values(), default=0)
        winners = [label for label, count in vote_counts.items() if count == max_votes]
        recommendation = winners[0] if len(winners) == 1 and max_votes else "MODEL_DISAGREEMENT"
        max_confidence = [
            confidence for values in votes.values() for confidence in values
            if confidence is not None
        ]
        review_rows.append({
            "review_id": review_id,
            "comment": comment,
            "actual_label": actual_label,
            "independent_model_recommendation": recommendation,
            "independent_model_votes": json.dumps(vote_counts, ensure_ascii=False),
            "highest_base_model_confidence": (
                f"{max(max_confidence):.6f}" if max_confidence else ""
            ),
            "all_model_predictions": json.dumps(predictions, ensure_ascii=False),
        })

    random.Random(SEED).shuffle(review_rows)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    batch_sizes = []
    for batch_index in range(BATCH_COUNT):
        batch = review_rows[batch_index::BATCH_COUNT]
        batch_sizes.append(len(batch))
        output_path = OUTPUT_DIR / f"review_batch_{batch_index + 1}.csv"
        with output_path.open("w", encoding="utf-8-sig", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=review_rows[0].keys() if review_rows else [
                "review_id", "comment", "actual_label", "independent_model_recommendation",
                "independent_model_votes", "highest_base_model_confidence", "all_model_predictions",
            ])
            writer.writeheader()
            writer.writerows(batch)
        print(f"Batch {batch_index + 1}: {len(batch):,} unique comments -> {output_path}")

    print(f"Input error rows: {len(source_rows):,}")
    print(f"Unique comment/label pairs: {len(review_rows):,}")
    print(f"Rows removed by grouping repeated model entries: {len(source_rows) - len(review_rows):,}")
    print(f"Batch sizes: {batch_sizes}")


if __name__ == "__main__":
    main()
