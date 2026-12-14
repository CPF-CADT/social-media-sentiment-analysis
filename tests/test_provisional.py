import json
import pytest
from backend import models_api as ml
from inference_service.predictor import load


def test_private_only(monkeypatch):
    version="provisional-fasttext-01"
    pin="a"*64
    model=dict(version=version,manifest=json.dumps(dict(architecture="fasttext-svm-v1",manifest_sha256=pin)))
    for k,v in dict(APP_ENV="test",ALLOW_OVERRIDE="true",MODEL_VERSION=version,YOUTUBE_APPROVED="false",
                    TRUSTED_MANIFEST_SHA256=pin,ORIGIN="http://127.0.0.1:3015",INFERENCE_URL="http://127.0.0.1:8015",
                    DATABASE_URL="postgresql://127.0.0.1/test",REDIS_URL="redis://127.0.0.1").items():
        monkeypatch.setenv(k,v)
    assert ml.private_ready(model)
    for k,v in dict(APP_ENV="production",ALLOW_OVERRIDE="false",YOUTUBE_APPROVED="true",
                    DATABASE_URL="postgresql://shared/db",TRUSTED_MANIFEST_SHA256="b"*64).items():
        with monkeypatch.context() as patch:
            patch.setenv(k,v)
            assert not ml.private_ready(model)
    monkeypatch.setenv("APP_ENV","production")
    with pytest.raises(ValueError,match="Private stack"):
        load()
