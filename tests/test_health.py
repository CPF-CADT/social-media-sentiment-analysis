from contextlib import nullcontext
from types import SimpleNamespace
from unittest.mock import Mock
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import HTTPException
from rq import Worker

from backend import ops


@pytest.fixture
def services(monkeypatch):
    monkeypatch.setenv("INTERNAL_TOKEN","a"*32)
    monkeypatch.setenv("YOUTUBE_APPROVED","false")
    monkeypatch.setattr(ops,"engine",lambda:SimpleNamespace(connect=lambda:nullcontext(None)))
    monkeypatch.setattr(ops.ml,"active",lambda db:{"version":"candidate"})
    monkeypatch.setattr(ops.ml,"describe",lambda db,m:{"target_verified":True})
    monkeypatch.setattr(ops.ml,"remote",Mock(return_value={"version":"candidate"}))
    monkeypatch.setattr(ops.ml,"check",Mock())
    store=Mock()
    monkeypatch.setattr(ops,"redis",lambda:store)
    worker=SimpleNamespace(worker_ttl=420,last_heartbeat=datetime.now(UTC),
                           queue_names=lambda:["collect","reports","score","topics"])
    monkeypatch.setattr(Worker,"all",lambda connection:[worker])
    return store,worker


def test_worker_recovery(services):
    store,worker=services
    worker.last_heartbeat-=timedelta(hours=1)
    assert ops.health_state()["workers"]["score"]=="unavailable"
    assert not ops.health_state()["analysis_ready"]
    worker.last_heartbeat=datetime.now(UTC)
    assert ops.health_state()["analysis_ready"]
    store.exists.return_value=False
    assert not ops.health_state()["analysis_ready"]
    store.ping.side_effect=ConnectionError()
    assert ops.health_state()["checks"]["redis"]=="unavailable"
    with pytest.raises(HTTPException) as err:
        ops.ready()
    assert err.value.status_code==503


def test_dependencies_independent(services,monkeypatch):
    ops.ml.remote.return_value="loading"
    assert ops.health_state()["model_state"]=="loading"
    assert ops.ready()["status"]=="degraded"
    ops.ml.remote.return_value={}
    ops.ml.check.side_effect=HTTPException(503)
    assert ops.health_state()["model_state"]=="verification failed"
    monkeypatch.setattr(ops,"engine",Mock(side_effect=ConnectionError()))
    checks=ops.health_state()["checks"]
    assert checks["database"]=="unavailable"
    assert checks["redis"]=="ok"
    assert checks["youtube"]=="authorization required"
