# Run Creator Insights

## Release review, 14 December 2026

Use the [hosting checklist](HOSTING_CHECKLIST.md) for the current startup sequence, production environment, admin creation, service checks, backup and rollback. On a clean local development host run `docker compose config -q`, then `docker compose up -d --build` and inspect `docker compose ps -a`. Open http://localhost:8080 and inspect /api/v1/health. Set production credentials before first initialization on a hosting installation. Follow the [versioned package guide](MODEL_INTEGRATION_GUIDE.md) for activation. The CLI was found on Windows but the engine pipe was missing.

## Historical notes

The current review supersedes earlier counts, environment observations and procedures.

## Compose workstation

Requires Docker Compose 2.24+ with Linux containers, build network access and sufficient storage for the CPU inference image. The repository does not include weights. In a fresh checkout run

```sh
docker compose up --build
```

Use http://localhost:8080/ for the UI and http://localhost:8000/docs for API documentation. The UI gateway serves the production API build and proxies /api/v1 to FastAPI. Use localhost exactly for browser origin checks. For another origin, override ORIGIN before starting. The internal inference port is not published. An unhealthy inference container is expected without a verified model. App access, registration, dataset upload and history remain available. A run without a registered model ends with MODEL_UNAVAILABLE.

The initialize service creates random local credentials once in the credentials volume. Preserve this with the database volume. The one-shot migrate service applies Alembic before the app and workers. No .env is required for local defaults. To specify credentials, run python -m backend.dev_env **before the first start**, or supply secrets externally. Never replace an existing deployment's credentials by regenerating .env. A mismatch is refused. Never commit generated files.

```sh
docker compose ps
docker compose logs migrate reconciler
docker compose exec api python /srv/start.py app python -m backend.cli admin operator@example.org
docker compose exec api python /srv/start.py app python -m backend.cli register-model
docker compose down
```

Run register-model only after mounting and verifying the approved model per BACKEND_HANDOFF.md. Use the same start.py wrapper for other CLI commands executed inside a running API container. The wrapper reads private files before dropping privileges. No generic startup command should activate an unevaluated model.

## Developer modes

Use Bun 1.4.5 with bun.lock, Node 22.22 or compatible recent Node 22. From frontend/ run bun install --frozen-lockfile. Use bun run dev:demo for a local explicit fixture preview, or bun run dev with VITE_DATA_MODE=api and VITE_API_BASE_URL=/api/v1. For Vite set the backend ORIGIN to the exact Vite origin, e.g. http://127.0.0.1:3000. Access the Vite page with the same hostname. It proxies /api to 127.0.0.1:8000. Use separate profiles for mock and real testing. Never deploy build:preview.

For manual native services use backend/dev.txt, PostgreSQL 16, Redis 7 and the worker instructions in BACKEND_HANDOFF.md. Never run test_live with a production queue or database. Windows local acceptance used portable processes. Use Linux workers for deployment.

## Release prerequisites

### Operator verification and recovery

Docker was missing from PATH and the standard Docker Desktop binary location on the audit machine. Install Docker Desktop with Linux containers or Linux Docker Engine with Compose 2.24+. Verify `docker version`, `docker compose version` and `docker compose config -q`. On a disposable project run `docker compose up -d --build`, then check `docker compose ps -a`. Require successful initialize and migrate exits, healthy PostgreSQL and Redis before workers, gateway liveness and API health. The inference readiness probe should stay unavailable without the reviewed bundle. Follow MODEL_VERIFICATION_REPORT.md for provisioning and cutover.

Use an isolated test account and an authorized import. Restart worker-score mid-job, restart Redis, then restart PostgreSQL separately. After each, check the reconciler heartbeat, queue backlog, report status, run history and prediction counts for duplicate or lost rows. Verify the same account and history after down and up without removing volumes. These Docker drills are pending. Redis AOF and PostgreSQL data use separate persistent volumes. RQ connectivity alone does not establish worker progress.

### Backup and restore

Quiesce writes and workers. In a restricted directory use a Linux shell, a unique destination and restrictive permissions. Use the PostgreSQL 16 client in the container. Keep encrypted off-host backups, separate credential escrow and the immutable model digest. Never place backups in Git.

```sh
set -eu
umask 077
backup="creator-$(date -u +%Y%m%dT%H%M%SZ).dump"
docker compose exec -T postgres pg_dump -U creator -Fc creator > "$backup"
sha256sum "$backup" > "$backup.sha256"
sha256sum -c "$backup.sha256"
docker compose exec -T postgres pg_restore --list < "$backup" > /dev/null
docker compose exec -T postgres createdb -U creator creator_restore_check
docker compose exec -T postgres pg_restore -U creator --exit-on-error --no-owner -d creator_restore_check < "$backup"
docker compose exec -T postgres psql -U creator -d creator_restore_check -c 'SELECT version_num FROM alembic_version' -c 'SELECT count(*) FROM predictions'
```

Perform restore drills in a separate isolated project with empty Redis. The example creates a new database and stops if it exists. Compare counts and ownership with the backup snapshot. Reapply erasure and retention decisions, invalidate sessions, migrate using the target release, and test reconciliation before cutover. Never replay production jobs in a restore drill. Record restored snapshot age and recovery duration. Approve RPO, RTO, retention and encryption key custody before production.

Monitor /api/v1/health/live separately from readiness. Restrict /metrics to operators. Alert on missing heartbeats, growing queue age, failed imports, elevated 5xx, sustained 429, model/version mismatch, inference latency, low coverage, low disk, backup failures and stale restores. Correlate by request ID. Exclude tokens, signed links, comments and CSV bodies from logs.

The Compose configuration is a local target. For public hosting terminate HTTPS at a trusted edge, use APP_ENV=production, APP_MODE=production, DEV_AUTO_USER=false, a matching HTTPS ORIGIN and explicit long random secrets. Restrict administrative endpoints, validate proxy client IP handling for rate limiting, protect Redis, isolate secrets and volumes, require encrypted backup/restore drills and verify deletion handling. Keep the service behind authenticated access. Do not expose the direct development API listener. Cross-origin browser calls are not supported. Do not enable unapproved YouTube collection.

Validate docker compose config -q, migrations and rollback in a disposable environment. Run CI, browser tests, image and dependency scans and controlled live-model acceptance. Review the security, compliance, email, accuracy and capacity blockers in DECISIONS.md and compliance.md. No external deployment was made.
