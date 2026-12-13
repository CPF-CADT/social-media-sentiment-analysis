# Backend handoff

For M7–M10 use [the model procedure](MODEL_VERIFICATION_REPORT.md) and [release gates](RELEASE_READINESS.md). Docker builds use separate Python 3.12 Linux runtime.lock files. Production activation cannot bypass the verification gate. The updated service rejects older manifests without snapshot and research digests.

The new backend is separate from app.py, dashboard, static, notebooks, frontend and the research environment. [Baseline](BACKEND_AUDIT.md), [wire contract](API_CONTRACT_NOTES.md), [decisions](DECISIONS.md), [acceptance](ACCEPTANCE_MATRIX.md) and [test report](TEST_REPORT.md) describe current limits.

## Local startup

Use [the deployment guide](DEPLOYMENT_GUIDE.md) for current startup, demos, CLI wrappers and secrets. Docker Compose starts the UI at localhost:8080 and the developer API at localhost:8000. No model is bundled. An unregistered model produces degraded health and MODEL_UNAVAILABLE.

## Code and services

| Files | Responsibility |
| --- | --- |
| backend/main.py, core.py, schema.py, generate.py | FastAPI composition, middleware, SQLAlchemy Core connection and transactions, OpenAPI and TypeScript |
| backend/auth.py, ops.py, cli.py | Opaque sessions, Argon2id via cryptography, settings, admin operations and telemetry |
| backend/migrations/versions/initial.* | Alembic 001 runs PostgreSQL DDL. Tenant-private videos fold owner links and channel fields into one record. Model manifests, thresholds, evaluation provenance, checkpoints, summaries and daily series use serialized JSON in text. Timestamps use canonical UTC strings. |
| backend/ingest.py, youtube.py | Validation, row mapping, owner scope, history, run actions, API v3 client via httpx |
| backend/worker.py | Durable tasks, reconciliation, page and chunk transactions, expiry and deletion |
| backend/models_api.py, inference_service/ | Public predictions and lifecycle, private single-process offline adapter wrapping utils/sentiment_predictor.py |
| backend/analytics.py, topics.py, reports.py | Counts, trends, feedback, evidence, clustering, downloadable exports |
| ml/ | Operator-only sampling, head training, packaging, evaluation, timing |
| tests/, perf/, .github/workflows/backend.yml | Local doubles, opt-in service integration, k6 probe and PR checks |

The API and gateway bind only to loopback. Inference is on a separate internal network. Use the exact same DATABASE_URL, REDIS_URL, ORIGIN, REPORT_SECRET and INTERNAL_TOKEN across appropriate processes for a native setup. PostgreSQL URLs use postgresql+psycopg. Set INFERENCE_URL to a private address. Use Linux for RQ. Install backend/dev.txt in an isolated venv, then `alembic upgrade head`, `uvicorn backend.main:app --no-access-log`, `python -m backend.worker` and separate `rq worker --url "$REDIS_URL" score` processes for score, collect, topics and reports. Install inference_service/requirements.txt separately and run `uvicorn inference_service.main:app --port 8001 --no-access-log` with one process. Do not install root research or labeling dependencies into serving images. Backend pins were installed on Windows. Inference image pins still require a build.

## Model operations

1. Review training rights, data splits, source commit, dependency compatibility and artifact origin. Never point joblib at an untrusted file. The existing local file has no approved manifest. Nothing reads it automatically.
2. Prepare a protected offline Hugging Face cache with all five snapshots. Record a real version string, full git_commit and pretrained object mapping each exact name in research.SENTIMENT, EMOTION and ENCODERS to a full 40-character revision in a private config JSON. Set HF_HUB_CACHE and HF_HUB_OFFLINE=1. With the inference environment, run `python -m ml.train TRAIN.csv CONFIG.json PRIVATE_NEW_DIRECTORY`. CSV columns are split (train only), video_id, text and label. This invokes the existing frozen feature extractors and fits sklearn heads only. Preserve original train and validation files privately. Never run against gold or change research outputs.
3. Independently verify manifest.json, model.joblib and the corresponding cache. Place the two files and hub/ in models/registry/ for read-only mounting. Supply the independently approved manifest SHA-256 via TRUSTED_MANIFEST_SHA256. Restart inference with `docker compose up -d --force-recreate inference`. Warmup loads each revision offline once. Check private /v1/model and /health/ready with X-Internal-Token, never expose the token to the browser. Run `docker compose exec api python /srv/start.py app python -m backend.cli register-model`. Only a loaded candidate registers.
4. In the backend environment on a trusted host connected to the private services, use `python -m ml.sample_gold POOL.csv TRAIN.csv VALIDATION.csv PRIVATE_NEW_DIRECTORY`. Authorized pool has id, video_id, text. Keep key.csv private, never open raw text as spreadsheet formulas. Use blind a/b sheets and adjudication per [decisions](DECISIONS.md). Freeze gold CSV columns id, video_id, text, a, b, adjudicator, label. Review attestation JSON includes reviewer, eval_set_sha256, independent_review, frozen and natural_mix. Last three are booleans. Keep signed evidence offline. Run `python -m ml.evaluate VERSION GOLD.csv TRAIN.csv VALIDATION.csv ATTESTATION.json`. A complete evaluation is stored even below threshold. Missing scores abort evaluation. Review exclusions and coverage separately. Never tune on gold.
5. Admin POST /admin/models/{id}/activate with {}. To roll back, remount the prior approved files and cache, reset trusted digest, recreate inference and activate the prior row. Drain in-flight work before switching. The service supports one resident version, so incompatible jobs fail closed. There is no zero-downtime hot swap. Run `python -m ml.benchmark BENCHMARK.csv` on authorized non-gold English texts and record CPU/GPU, latency and container peak memory separately via docker stats.

## Recovery, privacy and operations

PostgreSQL is authoritative. A task outbox feeds Redis AOF and RQ with task IDs. Each worker claims an expiring lease per page or batch. The reconciler runs every three seconds, redispatches missing queued work after two minutes, and fences stale work after five. Check worker logs, task.available, heartbeat and run_events before admin requeue. Jobs retry transient network/inference failures at 30, 120, 600 and 1800 seconds. Queue visibility can lag during outages. API cancellation invalidates a lease, preventing promotion. Progress percent stays null until success. An error fraction of at least 2% prevents promotion.

Uploads expire in 24 hours, raw payloads are removed at commit. Reports expire after 24 hours. Private async inputs and outputs expire after one hour. The prediction cache is scoped by dataset plus version and expires after one day. Sensitive data and exports live in PostgreSQL. Use encrypted storage and encrypted backups. Restrict operator and DB access. Account deletion cascades immediately. Operators can apply verified deletion requests with `python -m backend.cli purge USER_ID VIDEO_ID` or `python -m backend.cli erase-comment USER_ID VIDEO_ID COMMENT_ID` using internal IDs. These permanently erase dependent data. Verify the request, owner, backup policy and scope first. Reapply deletions before bringing any restored copy online.

Default YOUTUBE_APPROVED=false. Do not enable until the decisions in compliance.md are signed off. A positive YT_RETENTION_DAYS, restricted YOUTUBE_API_KEY and explicit YT_GRANTS JSON mapping account UUID to an array of approved video IDs are additionally required. Missing grants deny access. Revoke grants in every process and purge promptly. YT_LIMIT and YT_USER_LIMIT control daily allocation. The global guard stops at 90%. Comments are top-level only. CSV remains independent.

For production require HTTPS termination and exact ORIGIN, APP_ENV=production, APP_MODE=production and DEV_AUTO_USER=false. Enforce body limits at the gateway, strip untrusted forwarding headers, redact signed queries, and configure trusted proxy handling before using IP limits behind a proxy. Provision external secret management. Isolate PostgreSQL and Redis on a trusted network. This Compose target is local. Never expose RQ Redis publicly. Monitor /metrics with admin credentials. Alert on queue age over ten minutes, failures, unavailable model, quota or disk above 80%. Worker health checks currently test Redis CLI reachability. Check worker registrations separately.

Back up before migration and nightly using pg_dump -Fc with restricted credentials and encrypted destination. Test pg_restore --exit-on-error into a separate empty database quarterly. Preserve independent approved model and evaluation backups. Initial downgrade refuses destructive drops. For rollback stop writers, restore into an isolated database, check counts, tenant isolation and required erasures, then switch the application connection and image together. Avoid restoring stale queue state. Reconcile from SQL. Terraform under infra/ prepares private backup bucket settings only. No cloud deployment or automated release.

## Integration status

The exported frontend is integrated. See API_INTEGRATION_REPORT.md and TEST_REPORT.md for verified paths and outstanding gates.
