from pathlib import Path
import zipfile

import pandas as pd


ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / "data/commmnet_100k.csv"
OUTPUT = ROOT / "data/commmnet_24k.csv"
BATCH_DIR = ROOT / "data/test_train"
ZIP_PATH = ROOT / "data/test_train.zip"
SAMPLE_SIZE = 24_000
BATCH_SIZE = 800
SEED = 42


def main():
    for path in [OUTPUT, BATCH_DIR, ZIP_PATH]:
        if path.exists():
            raise FileExistsError(f"Output already exists: {path}")

    data = pd.read_csv(INPUT, dtype=str, keep_default_na=False, encoding="utf-8-sig")
    data = data[["comment_id", "comment", "sentiment"]]
    if len(data) < SAMPLE_SIZE or not data.comment_id.is_unique:
        raise ValueError("Need at least 24,000 rows with unique comment IDs.")

    sample = data.sample(n=SAMPLE_SIZE, replace=False, random_state=SEED)
    sample.to_csv(OUTPUT, index=False, encoding="utf-8-sig")
    BATCH_DIR.mkdir(parents=True)
    with zipfile.ZipFile(ZIP_PATH, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for number, start in enumerate(range(0, SAMPLE_SIZE, BATCH_SIZE), start=1):
            path = BATCH_DIR / f"batch_{number:03d}.csv"
            sample.iloc[start:start + BATCH_SIZE].to_csv(path, index=False, encoding="utf-8-sig")
            archive.write(path, arcname=f"test_train/{path.name}")

    print(f"Saved {len(sample):,} random comments: {OUTPUT}")
    print(f"Saved {SAMPLE_SIZE // BATCH_SIZE} batches of {BATCH_SIZE}: {BATCH_DIR}")


if __name__ == "__main__":
    main()
