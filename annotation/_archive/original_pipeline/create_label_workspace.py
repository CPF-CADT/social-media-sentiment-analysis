"""Create copy/paste prompts and blank label templates for the 24k sample."""

from pathlib import Path
import csv
import io
import zipfile


ROOT = Path(__file__).resolve().parents[1]
SOURCE_DIR = ROOT / "data/test_train"
PROMPT_FILE = ROOT / "data/commmnet_100k_labeling_prompt.txt"
OUTPUT_DIR = ROOT / "data/label"
ZIP_PATH = ROOT / "data/label.zip"


def main():
    if OUTPUT_DIR.exists() or ZIP_PATH.exists():
        raise FileExistsError("Label workspace or ZIP already exists; existing work will not be overwritten.")

    prompt = PROMPT_FILE.read_bytes().decode("utf-8")
    sources = sorted(SOURCE_DIR.glob("batch_*.csv"))
    expected_names = [f"batch_{number:03d}.csv" for number in range(1, 31)]
    if [p.name for p in sources] != expected_names:
        raise ValueError("Expected batch_001.csv through batch_030.csv in data/test_train.")

    batches = []
    all_ids = []
    for source in sources:
        with source.open(encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream)
            if reader.fieldnames != ["comment_id", "comment", "sentiment"]:
                raise ValueError(f"Unexpected columns: {source.name}")
            rows = list(reader)
        if len(rows) != 800:
            raise ValueError(f"Expected 800 records: {source.name}")
        all_ids.extend(row["comment_id"] for row in rows)
        batches.append((source.stem, rows))
    if len(all_ids) != 24_000 or len(set(all_ids)) != 24_000:
        raise ValueError("Expected 24,000 unique comment IDs.")

    prompt_dir = OUTPUT_DIR / "promt_label"
    label_dir = OUTPUT_DIR / "label"
    prompt_dir.mkdir(parents=True)
    label_dir.mkdir()

    for name, rows in batches:
        payload = io.StringIO(newline="")
        writer = csv.DictWriter(payload, fieldnames=["comment_id", "comment", "sentiment"], lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
        document = (
            prompt
            + f"\n\nBatch: {name}\nExpected records: {len(rows)}\n"
            + f"Save your response as: {name}.csv\n\n"
            + "The CSV referenced above is included below:\nBEGIN_COMMENTS_CSV\n"
            + payload.getvalue()
            + "END_COMMENTS_CSV\n"
        )
        (prompt_dir / f"{name}.txt").write_bytes(document.encode("utf-8"))
        with (label_dir / f"{name}.csv").open("w", encoding="utf-8-sig", newline="") as stream:
            writer = csv.writer(stream)
            writer.writerow(["comment_id", "sentiment"])
            writer.writerows((row["comment_id"], "") for row in rows)

    with zipfile.ZipFile(ZIP_PATH, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(OUTPUT_DIR.rglob("*")):
            if path.is_file():
                archive.write(path, arcname=str(path.relative_to(OUTPUT_DIR.parent)))
    print(f"Created 30 prompt files and 30 blank label templates for {len(all_ids):,} comments.")
    print(f"Workspace: {OUTPUT_DIR}")
    print(f"ZIP: {ZIP_PATH}")


if __name__ == "__main__":
    main()
