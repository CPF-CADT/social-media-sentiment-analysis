"""Generate models/manifest.json listing all *_summary.json files under models/."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT / "models"


def build_manifest() -> Path:
    summaries = sorted(
        str(p.relative_to(ROOT).as_posix())
        for p in MODELS_DIR.glob("*/*_summary.json")
        if p.is_file()
        and p.parent.name.startswith(("tfidf_", "word2vec_", "fasttext_"))
        and p.parent.name.endswith(("_logistic", "_svm", "_cnn_bilstm", "_mlp", "_mlp_frozen"))
    )
    manifest_path = MODELS_DIR / "manifest.json"
    manifest_path.write_text(
        json.dumps({"summaries": summaries}, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Wrote {len(summaries)} summary paths to {manifest_path}")
    return manifest_path


if __name__ == "__main__":
    build_manifest()
