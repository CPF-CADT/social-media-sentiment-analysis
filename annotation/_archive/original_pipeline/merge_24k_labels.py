"""Merge manual batch labels by ID, preserving source comments and existing labels."""

from collections import Counter, defaultdict
from pathlib import Path
import csv
import json
import os
import shutil
import tempfile


ROOT = Path(__file__).resolve().parents[1]
MASTER = ROOT / "data/commmnet_24k.csv"
LABEL_DIR = ROOT / "data/label/label"
SOURCE_DIR = ROOT / "data/test_train"
BACKUP = MASTER.with_name("commmnet_24k_before_merge.csv")
SUPPLEMENT = MASTER.with_name("commmnet_24k_missing_labels.csv")
MISSING = MASTER.with_name("commmnet_24k_remaining_labels.csv")
REPORT = MASTER.with_name("commmnet_24k_merge_report.json")
VALID_LABELS = {"Positive", "Neutral", "Negative"}


def main():
    with MASTER.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        columns = reader.fieldnames
        rows = list(reader)
    if not columns or not {"comment_id", "comment", "sentiment"}.issubset(columns):
        raise ValueError("Master CSV needs comment_id, comment, sentiment.")
    master_ids = {row["comment_id"] for row in rows}
    if len(rows) != 24_000 or len(master_ids) != len(rows):
        raise ValueError("Expected 24,000 unique master comment IDs.")

    labels = defaultdict(set)
    original_batches = {}
    batch_summaries = []
    file_ids = {}
    issues = []
    headers_missing = []
    duplicate_rows = 0
    for number in range(1, 31):
        filename = f"batch_{number:03d}.csv"
        with (SOURCE_DIR / filename).open(encoding="utf-8-sig", newline="") as stream:
            expected_ids = {row["comment_id"] for row in csv.DictReader(stream)}
        original_batches.update({comment_id: filename for comment_id in expected_ids})
        path = LABEL_DIR / filename
        batch_ids = set()
        records = []
        if path.exists():
            with path.open(encoding="utf-8-sig", newline="") as stream:
                records = [r for r in csv.reader(stream) if r and any(v.strip() for v in r)]
            if records and [v.strip().casefold() for v in records[0]] == ["comment_id", "sentiment"]:
                records = records[1:]
            elif records:
                headers_missing.append(filename)
        else:
            issues.append({"file": filename, "issue": "missing_file"})

        for record in records:
            if len(record) != 2:
                issues.append({"file": filename, "issue": "invalid_row", "record": record})
                continue
            comment_id, sentiment = (value.strip() for value in record)
            if comment_id not in master_ids:
                issues.append({"file": filename, "issue": "unknown_id", "comment_id": comment_id})
                continue
            if not sentiment:
                continue
            if sentiment not in VALID_LABELS:
                issues.append({"file": filename, "issue": "invalid_label", "comment_id": comment_id, "label": sentiment})
                continue
            if comment_id not in expected_ids:
                issues.append({"file": filename, "issue": "id_from_other_batch", "comment_id": comment_id})
            if comment_id in labels:
                duplicate_rows += 1
            labels[comment_id].add(sentiment)
            batch_ids.add(comment_id)

        file_ids[filename] = batch_ids
        batch_summaries.append({"file": filename, "records": len(records),
            "expected_ids": len(expected_ids), "matching_ids": len(expected_ids & batch_ids),
            "missing_expected_ids": len(expected_ids - batch_ids)})

    supplemental_labels_read = 0
    if SUPPLEMENT.exists():
        with SUPPLEMENT.open(encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream)
            if not reader.fieldnames or not {"comment_id", "sentiment"}.issubset(reader.fieldnames):
                raise ValueError("Supplement CSV needs comment_id and sentiment columns.")
            for record in reader:
                comment_id = (record.get("comment_id") or "").strip()
                sentiment = (record.get("sentiment") or "").strip()
                if not sentiment:
                    continue
                if comment_id not in master_ids or sentiment not in VALID_LABELS:
                    issues.append({"file": SUPPLEMENT.name, "issue": "invalid_supplement_label",
                                   "comment_id": comment_id, "label": sentiment})
                    continue
                labels[comment_id].add(sentiment)
                supplemental_labels_read += 1

    before = sum(row["sentiment"].strip() in VALID_LABELS for row in rows)
    added = 0
    conflicts = []
    for row in rows:
        candidates = labels.get(row["comment_id"], set())
        existing = row["sentiment"].strip()
        if len(candidates) > 1 or (existing and candidates and candidates != {existing}):
            conflicts.append({"comment_id": row["comment_id"], "existing": existing,
                              "batch_labels": sorted(candidates)})
            continue
        if candidates and not existing:
            row["sentiment"] = next(iter(candidates))
            added += 1

    if added:
        if not BACKUP.exists():
            shutil.copy2(MASTER, BACKUP)
        with tempfile.NamedTemporaryFile("w", encoding="utf-8-sig", newline="",
                                         dir=MASTER.parent, delete=False) as stream:
            temporary_path = Path(stream.name)
            writer = csv.DictWriter(stream, fieldnames=columns)
            writer.writeheader()
            writer.writerows(rows)
        os.replace(temporary_path, MASTER)

    missing_rows = [{"batch_file": original_batches.get(row["comment_id"], ""),
                     "comment_id": row["comment_id"], "comment": row["comment"], "sentiment": row["sentiment"]}
                    for row in rows if row["sentiment"].strip() not in VALID_LABELS]
    with MISSING.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=["batch_file", "comment_id", "comment", "sentiment"])
        writer.writeheader()
        writer.writerows(missing_rows)

    names = list(file_ids)
    repeated_batches = [[a, b] for i, a in enumerate(names) for b in names[i + 1:]
                        if file_ids[a] and file_ids[a] == file_ids[b]]
    summary = {"master": str(MASTER), "master_rows": len(rows), "filled_before": before,
               "new_labels_added": added, "filled_after": before + added,
               "supplemental_labels_read": supplemental_labels_read,
               "remaining_labels_file": str(MISSING),
               "missing_labels": len(missing_rows), "duplicate_label_rows": duplicate_rows,
               "headerless_files_read": headers_missing, "repeated_id_sets": repeated_batches,
               "label_counts": dict(Counter(row["sentiment"] for row in rows if row["sentiment"] in VALID_LABELS)),
               "conflicts": conflicts, "issues": issues, "batch_summaries": batch_summaries}
    REPORT.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"Merged {added:,} new labels; {before + added:,}/{len(rows):,} comments labeled.")
    print(f"Still missing: {len(missing_rows):,}. Conflicts requiring review: {len(conflicts):,}.")
    print(f"Supplemental labels read: {supplemental_labels_read:,}; source file preserved.")
    print(f"Headerless files recovered: {headers_missing}")
    print(f"Repeated batches: {repeated_batches}")
    print(f"Missing comments: {MISSING}")
    print(f"Detailed report: {REPORT}")


if __name__ == "__main__":
    main()
