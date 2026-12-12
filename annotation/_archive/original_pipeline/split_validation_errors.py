"""Create three balanced CSVs for reviewing unique validation comments."""

import csv
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]

INPUT_FILE = BASE_DIR / "results/svm_final_comparison/validation_errors.csv"
OUTPUT_DIR = INPUT_FILE.parent / "data"

BATCH_COUNT = 3
REVIEW_FIELDS = ["comment_id", "comment", "actual_label", "reviewed_label"]


def main():
    unique_comments = {}

    # Read and remove duplicate comments
    with INPUT_FILE.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)

        for row in reader:
            comment_id = row["comment_id"]

            if comment_id not in unique_comments:
                unique_comments[comment_id] = {
                    "comment_id": comment_id,
                    "comment": row["comment"],
                    "actual_label": row["actual_label"],
                    "reviewed_label": "",
                }

    comments = list(unique_comments.values())
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    # Split into three equally sized batches
    for i in range(BATCH_COUNT):
        batch = comments[i::BATCH_COUNT]
        path = OUTPUT_DIR / f"review_batch_{i + 1:02d}.csv"

        with path.open("x", encoding="utf-8-sig", newline="") as destination:
            writer = csv.DictWriter(destination, fieldnames=REVIEW_FIELDS)
            writer.writeheader()
            writer.writerows(batch)

        print(f"{path.name}: {len(batch)} comments")

    print(f"Total unique comments: {len(comments)}")


if __name__ == "__main__":
    main()
