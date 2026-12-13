"""Package, service boundary and deployment checks. No model files are deserialized."""
import json
import os
from pathlib import Path
from unittest.mock import Mock

import pytest
from fastapi import HTTPException

from backend import models_api as ml
from backend.runtime import validate_environment
from inference_service import predictor
from inference_service.package import Manifest, digest, select_root, verify
from ml.package_model import assemble


@pytest.fixture
def bundle(tmp_path):
    source=tmp_path/"source"
    source.mkdir()
    (source/"model.joblib").write_bytes(b"intentionally not a pickle")
    metadata=dict(version="audit-1",git_commit="1"*40,training_date="2026-01-01T00:00:00Z",
        training_dataset_sha256="a"*64,research_sha256="b"*64,
        artifact_sha256=digest(source/"model.joblib"),library_versions={"test":"1"},
        pretrained={"fixture/repo":"c"*40},snapshot_sha256={"fixture/test":"d"*64})
    (source/"manifest.json").write_text(json.dumps(metadata))
    report=tmp_path/"report.json"
    report.write_text('{"reported_accuracy":null}')
    target=tmp_path/metadata["version"]
    pin=assemble(source,target,report,"QA","test only",list(ml.labels))
    return target,pin


def test_schema_and_pin(bundle,monkeypatch):
    assert json.loads(Path("contracts/model-package.schema.json").read_text())==Manifest.model_json_schema()
    target,pin=bundle
    data=verify(target,pin,target.name)
    assert data["manifest_sha256"]==pin
    assert data["reported_accuracy"] is None
    with pytest.raises(ValueError,match="Untrusted"):
        verify(target,"0"*64,target.name)
    with pytest.raises(ValueError,match="Version mismatch"):
        verify(target,pin,"wrong")
    monkeypatch.setenv("REGISTRY",str(target.parent))
    monkeypatch.setenv("MODEL_VERSION","../audit-1")
    with pytest.raises(ValueError):
        select_root()
    monkeypatch.setenv("MODEL_VERSION",target.name)
    monkeypatch.setenv("TRUSTED_MANIFEST_SHA256",pin)
    with pytest.raises(ValueError,match="Runtime mismatch"):
        predictor.load()


@pytest.mark.parametrize("name",["model.joblib","labels.json","evaluation.json","requirements.lock","preprocessing.json"])
def test_package_tamper(bundle,name):
    target,pin=bundle
    (target/name).write_bytes(b"tamper")
    with pytest.raises(ValueError,match="checksum"):
        verify(target,pin,target.name)


def test_output_contract(monkeypatch):
    item=dict(status="scored",label="negative",probabilities=dict(negative=.7,neutral=.2,positive=.1),
              confidence=.7,low_confidence=False)
    remote=Mock(return_value={"items":[item],"model_version":"test"})
    monkeypatch.setattr(ml,"remote",remote)
    assert ml.infer("test",["example"],.8)[0]["low_confidence"]
    for changes in (dict(confidence=.8),dict(status="unsupported_language"),dict(label="neutral"),
                    dict(probabilities=None),dict(probabilities=dict(negative=1,neutral=1,positive=0))):
        remote.return_value["items"]=[item|changes]
        with pytest.raises(HTTPException) as error:
            ml.infer("test",["example"],.6)
        assert error.value.detail[0]=="MODEL_UNAVAILABLE"


def test_single_validation_and_close():
    adapter=predictor.Predictor(None,str.strip,lambda text:"en")
    assert adapter.predict_one(" ")["status"]=="unscorable_empty"
    assert adapter.predict_one("ខ្មែរ")["status"]=="unsupported_language"
    for invalid in ([],["x"]*257,["a"*5001],[None],"oops"):
        with pytest.raises(ValueError):
            adapter.predict_detailed(invalid)
    adapter.close()
    assert not adapter.cache and adapter.model is None


def test_production_startup(monkeypatch):
    for key,value in dict(APP_ENV="production",ORIGIN="https://app.example.org",APP_MODE="production",
            DATABASE_URL="postgresql+psycopg://db/db",REDIS_URL="redis://cache/0",
            REPORT_SECRET="a"*36,INTERNAL_TOKEN="b"*36,DEV_AUTO_USER="false",
            ALLOW_OVERRIDE="false",YOUTUBE_APPROVED="false").items():
        monkeypatch.setenv(key,value)
    validate_environment()
    for key,value in (("APP_MODE","demo"),("ALLOW_OVERRIDE","true"),("DEV_AUTO_USER","true"),
            ("ORIGIN","http://example.org"),("ORIGIN","https://example.org/path"),
            ("INTERNAL_TOKEN",os.environ["REPORT_SECRET"]),("SYNC_LIMIT","257")):
        with monkeypatch.context() as changed:
            changed.setenv(key,value)
            with pytest.raises(RuntimeError):
                validate_environment()

