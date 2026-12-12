"""Create seeded, blind annotation chunks from the YouTube comments."""

import csv
import random
from pathlib import Path


HERE = Path(__file__).resolve().parent
DATA = HERE.parents[1] / "data"
CHUNK_SIZE = 100


def write_csv(path, fields, rows):
    with path.open("x", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(fields)
        writer.writerows(rows)


def main():
    input_dir = HERE / "input"
    key_path = HERE / "key.csv"
    index_path = HERE / "index.csv"
    if any(path.exists() for path in (input_dir, key_path, index_path, HERE / "output")):
        raise SystemExit("Blind inputs or annotation outputs already exist.")

    splits = {}
    with (DATA / "commmnet_24k_split.csv").open(
        encoding="utf-8-sig", newline=""
    ) as handle:
        for row in csv.DictReader(handle):
            comment_id = row["comment_id"]
            if comment_id.startswith("yt_"):
                if comment_id in splits:
                    raise ValueError(f"Duplicate split entry for {comment_id}")
                splits[comment_id] = row["split"]

    comments = {}
    with (DATA / "commmnet_24k.csv").open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            comment_id = row["comment_id"]
            if comment_id.startswith("yt_"):
                if comment_id in comments:
                    raise ValueError(f"Duplicate comment {comment_id}")
                comments[comment_id] = row["comment"]

    if not comments or comments.keys() != splits.keys():
        raise ValueError("The dataset and split file must cover the same YouTube comments.")
    if set(splits.values()) - {"validation", "test", "train"}:
        raise ValueError("Unexpected split name in the YouTube comments.")

    rng = random.Random(42)
    comment_ids = sorted(comments)
    rng.shuffle(comment_ids)
    key = [(f"L{number:05d}", cid) for number, cid in enumerate(comment_ids, 1)]
    records = list(key)
    rng.shuffle(records)

    priority = []
    training = []
    for label_id, comment_id in records:
        group = training if splits[comment_id] == "train" else priority
        group.append((label_id, comments[comment_id]))

    input_dir.mkdir()
    index = []
    for group_name, group in (("PRIORITY", priority), ("TRAIN", training)):
        for offset in range(0, len(group), CHUNK_SIZE):
            name = f"chunk_{len(index) + 1:04d}.csv"
            chunk = group[offset : offset + CHUNK_SIZE]
            write_csv(input_dir / name, ("label_id", "comment"), chunk)
            index.append((name, group_name, len(chunk)))

    write_csv(key_path, ("label_id", "comment_id"), key)
    write_csv(index_path, ("chunk", "group", "row_count"), index)
    print(f"Wrote {len(key):,} comments to {len(index)} blind chunks.")


if __name__ == "__main__":
    main()
