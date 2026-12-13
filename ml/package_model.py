"""Assemble a versioned handoff from reviewed research output. Never loads a pickle."""
import argparse
import json
import shutil
from pathlib import Path

from inference_service.package import Manifest, digest, verify


def assemble(source, destination, report, name, provenance, order):
    data = json.loads((source / "manifest.json").read_text(encoding="utf8"))
    evaluation = json.loads(report.read_text(encoding="utf8"))
    if "reported_accuracy" not in evaluation:
        raise ValueError("Include reported_accuracy as a fraction or null")
    if destination.name != data["version"] or destination.exists():
        raise ValueError("Use a new directory named for the model version")
    weights = source / "model.joblib"
    if weights.is_symlink() or digest(weights) != data["artifact_sha256"]:
        raise ValueError("Source weights disagree with training manifest")
    lock = Path(__file__).resolve().parents[1] / "inference_service" / "runtime.lock"
    data.update(schema_version=1, name=name, architecture="frozen-ensemble-v1",
                preprocessing_version="research-clean-v1", label_order=order, languages=["en"],
                max_text_chars=5000, max_batch=256, output_schema="creator.sentiment.v1",
                dataset_provenance=provenance, reported_accuracy=evaluation["reported_accuracy"],
                tokenizer_revisions=data["pretrained"])
    assets = {"model.joblib": weights, "requirements.lock": lock, "evaluation.json": report}
    metadata = {"labels.json": order, "preprocessing.json": {"version": data["preprocessing_version"]}}
    destination.mkdir(parents=True,exist_ok=False)
    for filename, path in assets.items():
        shutil.copyfile(path, destination / filename)
    for filename, value in metadata.items():
        (destination / filename).write_bytes(json.dumps(value, sort_keys=True).encode())
    data["files"] = {filename: digest(destination / filename) for filename in [*assets, *metadata]}
    Manifest.model_validate(data)
    manifest = destination / "manifest.json"
    manifest.write_bytes(json.dumps(data, sort_keys=True, indent=2, allow_nan=False).encode())
    checksum = digest(manifest)
    verify(destination, checksum, destination.name)
    return checksum


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("report", type=Path)
    parser.add_argument("--name", required=True)
    parser.add_argument("--provenance", required=True)
    parser.add_argument("--order", nargs=3, required=True)
    args = parser.parse_args()
    print("Review manifest before trusting:", assemble(**vars(args)))

