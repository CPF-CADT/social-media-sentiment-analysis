"""Disposable Playwright stack only. Never imported or copied by serving images."""
import os
import time
from contextlib import asynccontextmanager
from threading import Event, Thread
from unittest.mock import patch

if (os.getenv("CI_INTEGRATION") != "1" or os.getenv("APP_ENV") != "test"
        or os.getenv("APP_MODE") != "demo" or os.getenv("YOUTUBE_APPROVED") != "false"):
    raise RuntimeError("Requires the isolated demo browser test environment")

from backend.core import DB, engine, dump, uid
from backend.main import app
from backend.worker import execute, reconcile

IDS = ("kJQP7kiw5Fk", "TestVideo02")


def recorded(db, user, key, comments=False, token=None):
    assert key in IDS and token is None
    if not comments:
        return dict(title="Fixture " + key, channel_title="Test channel",
                    published_at="2025-01-01T00:00:00Z", thumbnail_url=None), 36
    return dict(items=[dict(snippet=dict(topLevelComment=dict(id=str(i), snippet=dict(
        textDisplay=f"Test comment about lighting {i}", publishedAt="2025-01-02T12:00:00Z"))))
        for i in range(36)])


def predictions(version, texts, threshold):
    assert version.startswith("fixture-")
    return [dict(status="scored", label="positive", language="en", confidence=.8,
                 probabilities=dict(positive=.8, neutral=.1, negative=.1), low_confidence=.8 < threshold)
            for _ in texts]


def consume(stop):
    while not stop.wait(.25):
        with engine().connect() as connection:
            db = DB(connection)
            reconcile(db, lambda queue, task_id: execute(db, task_id))


@asynccontextmanager
async def lifespan(application):
    version = "fixture-" + uid()
    with engine().begin() as connection:
        db = DB(connection)
        if db.one("SELECT id FROM model_versions WHERE status='active'"):
            raise RuntimeError("Refusing to run with an active model")
        db.insert("model_versions", id=uid(), version=version, status="candidate",
                  manifest=dump(dict(version=version)))
    stop = Event()
    with patch("backend.youtube.permitted", side_effect=lambda user, key: key in IDS), \
         patch("backend.youtube.fetch", side_effect=recorded), \
         patch("backend.ingest.active", return_value=dict(version=version)), \
         patch("backend.models_api.available", return_value=version), \
         patch("backend.models_api.infer", side_effect=predictions), \
         patch.dict(os.environ, YT_RETENTION_DAYS="1"):
        thread = Thread(target=consume, args=(stop,), daemon=True)
        thread.start()
        try:
            yield
        finally:
            stop.set()
            thread.join(5)


app.router.lifespan_context = lifespan
