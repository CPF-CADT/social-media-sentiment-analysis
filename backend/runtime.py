"""Deployment checks shared by the API, workers and operator probes."""
import json
import os
import socket
from datetime import UTC, datetime
from urllib.parse import urlsplit

from rq import Worker


def validate_environment():
    env = os.environ
    if env.get("APP_ENV", "production") != "production":
        return
    origin = urlsplit(env.get("ORIGIN", ""))
    if (origin.scheme != "https" or not origin.hostname or origin.username is not None
            or origin.geturl() != "https://" + origin.netloc or not 1 <= (origin.port or 443) <= 65535):
        raise RuntimeError("Production requires an exact HTTPS ORIGIN without a path")
    if (env.get("APP_MODE", "production") != "production" or env.get("DEV_AUTO_USER", "false") != "false"
            or env.get("ALLOW_OVERRIDE", "false") != "false"):
        raise RuntimeError("Unsafe production mode")
    keys = [env.get(name, "") for name in ("REPORT_SECRET", "INTERNAL_TOKEN")]
    if len(set(keys)) != 2 or any(len(key) < 32 or not key.isascii() or not key.isprintable()
                                  or key.strip() != key for key in keys):
        raise RuntimeError("Require distinct production service credentials")
    if not env.get("DATABASE_URL", "").startswith("postgresql+psycopg://") or not env.get("REDIS_URL"):
        raise RuntimeError("Missing production data services")
    if not 1 <= int(env.get("TEXT_LIMIT", "5000")) <= 5000 or not 1 <= int(env.get("SYNC_LIMIT","100")) <= 256:
        raise RuntimeError("Input limits exceed the inference contract")
    if env.get("YOUTUBE_APPROVED") == "true":
        grants = json.loads(env.get("YT_GRANTS", "{}"))
        if (not env.get("YOUTUBE_API_KEY") or int(env.get("YT_RETENTION_DAYS","0")) < 1
                or not isinstance(grants,dict) or not grants
                or any(not isinstance(ids,list) or not all(isinstance(i,str) for i in ids)
                       for ids in grants.values())):
            raise RuntimeError("YouTube requires scoped grants, API key and retention")


def live_queues(connection, hostname=None):
    queues = set()
    for worker in Worker.all(connection=connection):
        if hostname and worker.hostname != hostname:
            continue
        stamp = worker.last_heartbeat
        if stamp and (datetime.now(UTC)-stamp.replace(tzinfo=UTC)).total_seconds() < worker.worker_ttl + 60:
            queues.update(worker.queue_names())
    return queues


if __name__ == "__main__":
    from .core import redis
    if os.environ["WORKER_QUEUE"] not in live_queues(redis(), socket.gethostname()):
        raise SystemExit("Worker heartbeat missing")

