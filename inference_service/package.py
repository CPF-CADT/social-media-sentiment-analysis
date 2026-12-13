"""Validate a reviewed model bundle without deserializing its weights."""
import hashlib
import json
import os
import re
from datetime import datetime
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Digest = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
Revision = Annotated[str, Field(pattern=r"^[0-9a-f]{40}$")]
Version = Annotated[str, Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$")]
Label = Literal["negative", "neutral", "positive"]


class Manifest(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    schema_version: Literal[1]
    name: str = Field(min_length=1, max_length=120)
    version: Version
    architecture: Version
    preprocessing_version: Version
    label_order: list[Label] = Field(min_length=3, max_length=3)
    languages: list[str] = Field(min_length=1)
    max_text_chars: Literal[5000]
    max_batch: Literal[256]
    output_schema: Literal["creator.sentiment.v1"]
    git_commit: Revision
    training_date: datetime
    training_dataset_sha256: Digest
    dataset_provenance: str = Field(min_length=1, max_length=500)
    reported_accuracy: float | None = Field(ge=0, le=1, strict=True)
    library_versions: dict[str, str]
    pretrained: dict[str, Revision]
    tokenizer_revisions: dict[str, Revision]
    snapshot_sha256: dict[str, Digest]
    research_sha256: Digest
    artifact_sha256: Digest
    files: dict[str, Digest]

    @model_validator(mode="after")
    def consistent(self):
        if len(set(self.label_order)) != 3 or self.training_date.tzinfo is None:
            raise ValueError("Expected distinct labels and timezone-aware training date")
        if self.files.get("model.joblib") != self.artifact_sha256:
            raise ValueError("Inconsistent weight digest")
        required = {"preprocessing.json", "labels.json", "requirements.lock", "evaluation.json"}
        if not required.issubset(self.files) or not self.snapshot_sha256:
            raise ValueError("Incomplete model package")
        return self


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def select_root():
    root = Path(os.getenv("REGISTRY", "/registry"))
    version = os.getenv("MODEL_VERSION", "")
    if version:
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}", version):
            raise ValueError("Invalid model version")
        root = root / version
    if root.is_symlink():
        raise ValueError("Use an immutable directory")
    return root


def verify(root, expected, version=""):
    path = root / "manifest.json"
    if path.is_symlink() or path.stat().st_size > 4_000_000:
        raise ValueError("Invalid manifest file")
    raw = path.read_bytes()
    actual = hashlib.sha256(raw).hexdigest()
    if actual != expected:
        raise ValueError("Untrusted manifest")
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError("Invalid manifest")
    # Keep the original ml.train flat layout available with its pinned digest.
    if version or "schema_version" in data:
        manifest = Manifest.model_validate(data)
        if version and version != manifest.version:
            raise ValueError("Version mismatch")
        for name, checksum in manifest.files.items():
            if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", name) or name == "manifest.json":
                raise ValueError("Invalid package filename")
            asset = root / name
            if asset.is_symlink() or digest(asset) != checksum:
                raise ValueError("Package checksum mismatch")
        for name, value in (("labels.json", manifest.label_order),
                            ("preprocessing.json", {"version": manifest.preprocessing_version})):
            if json.loads((root / name).read_text(encoding="utf8")) != value:
                raise ValueError("Metadata disagrees with manifest")
        report = json.loads((root / "evaluation.json").read_text(encoding="utf8"))
        if not isinstance(report,dict) or report.get("reported_accuracy","missing") != manifest.reported_accuracy:
            raise ValueError("Inconsistent evaluation report")
    else:
        weights = root / "model.joblib"
        if weights.is_symlink() or digest(weights) != data["artifact_sha256"]:
            raise ValueError("Invalid artifact")
    if "manifest_sha256" in data:
        raise ValueError("Reserved field")
    return data | {"manifest_sha256": actual}


if __name__ == "__main__":
    info = verify(select_root(), os.environ["TRUSTED_MANIFEST_SHA256"], os.getenv("MODEL_VERSION", ""))
    print(json.dumps({"version": info["version"], "manifest_sha256": info["manifest_sha256"]}))

