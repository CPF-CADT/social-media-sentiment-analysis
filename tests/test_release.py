import hashlib
import sys
from types import SimpleNamespace

import pytest

def test_access_logging_uses_route_templates(caplog):
    import logging
    from backend.core import app
    from fastapi.testclient import TestClient
    with caplog.at_level(logging.INFO), TestClient(app) as client:
        assert logging.getLogger("uvicorn.access").disabled
        client.get("/absent?sig=PRIVATE_TEST_QUERY")
        assert "PRIVATE_TEST_QUERY" not in "\n".join(
            r.getMessage() for r in caplog.records if r.name.startswith("uvicorn"))
        assert any("elapsed_ms" in r.getMessage() for r in caplog.records)

from inference_service.predictor import snapshot_hashes, WEIGHTS
from ml.evaluate import reject_leakage
from ml.provision import names

def test_production_cannot_override(monkeypatch):
    from backend.models_api import override_allowed
    monkeypatch.setenv("ALLOW_OVERRIDE","true")
    monkeypatch.setenv("APP_ENV","production")
    assert not override_allowed()
    monkeypatch.setenv("APP_ENV","test")
    assert override_allowed()


def test_independent_examples():
    gold = [{"id":"a","text":"Nice clip"}]
    reject_leakage(gold,[{"text":"Another video"}])
    for seen in [{"id":"a","text":"Different"}, {"text":" NICE   clip "}]:
        with pytest.raises(ValueError):
            reject_leakage(gold,[seen])
    with pytest.raises(ValueError):
        reject_leakage(gold*2,[])


def test_snapshot_integrity(tmp_path,monkeypatch):
    assert len(names()) == 5
    assert set(names())==set(WEIGHTS)
    monkeypatch.setitem(WEIGHTS,"fixture",dict(revision="a"*40,file="model.safetensors",
                        sha256=hashlib.sha256(b"fixture").hexdigest()))
    def snapshot(repo,revision,local_files_only):
        assert local_files_only and revision=="a"*40
        return tmp_path
    monkeypatch.setitem(sys.modules,"huggingface_hub",SimpleNamespace(snapshot_download=snapshot))
    pins={"fixture":"a"*40}
    with pytest.raises(ValueError):
        snapshot_hashes({"fixture":"main"})
    with pytest.raises(ValueError):
        snapshot_hashes(pins)
    asset=tmp_path/"model.safetensors"
    asset.write_bytes(b"fixture")
    expected=snapshot_hashes(pins)
    assert expected["fixture/model.safetensors"]==hashlib.sha256(b"fixture").hexdigest()
    asset.write_bytes(b"changed")
    with pytest.raises(ValueError,match="digest"):
        snapshot_hashes(pins)
    asset.write_bytes(b"fixture")
    (tmp_path/"unexpected.py").touch()
    with pytest.raises(ValueError):
        snapshot_hashes(pins)
