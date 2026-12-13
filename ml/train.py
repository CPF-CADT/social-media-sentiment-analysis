"""Train only the original sklearn heads from a reviewed CSV, offline."""
import os
import sys
import csv
import json
import hashlib
import re
from pathlib import Path
from importlib.metadata import version
from datetime import datetime,UTC
from inference_service.predictor import LIBRARIES,LABELS

def main():
    dataset,config,destination=map(Path,sys.argv[1:])
    os.environ["HF_HUB_OFFLINE"]="1"
    from utils import sentiment_predictor as research
    from inference_service.predictor import pinned_features,snapshot_hashes
    config=json.loads(config.read_text())
    if not re.fullmatch("[0-9a-f]{40}",config["git_commit"]):
        raise ValueError("Expected full training commit")
    with dataset.open(encoding="utf-8-sig",newline="") as f:
        rows=list(csv.DictReader(f))
    if any(r["split"]!="train" or not r["video_id"] for r in rows):
        raise ValueError("Expected only train rows with video provenance")
    labels=[r["label"].lower() for r in rows]
    if set(labels)!=LABELS:
        raise ValueError("Three sentiment classes required")
    snapshots=snapshot_hashes(config["pretrained"])
    features=pinned_features(research,config["pretrained"])
    texts=[research.clean(r["text"]) for r in rows]
    if not all(texts):
        raise ValueError("Review empty training texts")
    model=research.SentimentModel(features)
    import numpy as np
    np.random.seed(42)
    model.fit(texts,np.array([x.title() for x in labels]),features(texts))
    destination.mkdir(parents=True,exist_ok=False)
    artifact=destination/"model.joblib"
    model.save(artifact)
    manifest=dict(version=config["version"],git_commit=config["git_commit"],pretrained=config["pretrained"],
        snapshot_sha256=snapshots,research_sha256=hashlib.sha256(Path(research.__file__).read_bytes()).hexdigest(),
        training_date=datetime.now(UTC).isoformat(),library_versions={k:version(k) for k in LIBRARIES},
        training_dataset_sha256=hashlib.sha256(dataset.read_bytes()).hexdigest(),
        artifact_sha256=hashlib.sha256(artifact.read_bytes()).hexdigest())
    raw=json.dumps(manifest,sort_keys=True,indent=2).encode()
    (destination/"manifest.json").write_bytes(raw)
    print("Review before trusting",hashlib.sha256(raw).hexdigest())

if __name__=="__main__":
    main()
