# Creator Insights hosting checklist

## Before first startup

- [ ] Use a private host with Docker Engine and Compose supporting optional env_file entries. Verify available RAM and disk with the actual model and backup sizes. Reserve loopback 8080. Run commands from the extracted project root.
- [ ] For a fresh development stack use the defaults. For hosting, create a protected .env from .env.example before initialization. Set APP_ENV=production, APP_MODE=production, DEV_AUTO_USER=false, ALLOW_OVERRIDE=false and ORIGIN to the exact HTTPS origin without a path. Supply separate random ASCII POSTGRES_PASSWORD, INTERNAL_TOKEN and REPORT_SECRET values of at least 32 characters each. Back them up separately. Existing credential volumes reject mismatched values.
- [ ] Keep YOUTUBE_APPROVED=false, YT_GRANTS={}, YT_RETENTION_DAYS=0 and the key empty until grants, quotas, retention and policy approval are documented. Follow [model qualification](MODEL_INTEGRATION_GUIDE.md) before opening analysis.
- [ ] Terminate TLS at a trusted edge pointing to 127.0.0.1:8080. Restrict access to direct API port 8000 and internal services. Test cookies, origin checks, upload limits and timeouts. Resolve shared IP throttling before allowing public traffic. The API ignores proxy headers, so validate a trusted proxy configuration and per-client throttling without trusting arbitrary forwarded headers.

## Start and inspect

```bash
docker compose config -q
docker compose up -d --build
docker compose ps -a
docker compose logs --tail=100 initialize migrate api reconciler worker-score inference
curl -fsS http://localhost:8080/api/v1/health/live
curl -fsS http://localhost:8080/api/v1/health/ready
curl -fsS http://localhost:8080/api/v1/health
docker compose exec api python /srv/start.py app python -m backend.cli admin operator@example.org
```

Substitute the operator email and enter a password at the prompt. Open http://localhost:8080 for local development or the configured HTTPS origin for hosting. Confirm initialize and migrate exited zero, PostgreSQL and Redis are healthy, the reconciler is current and collect, score, topics and reports have workers. Missing weights may leave inference unhealthy and the API degraded with HTTP 200. Require analysis_ready and a verified model identity for a scoring release.

- [ ] Exercise registration, reload, logout, settings, owner isolation, CSV mapping, worker completion, comparison, signed CSV/PDF downloads, admin denial and audit records on staging. Check document retention, support and account recovery procedures.
- [ ] Monitor protected /metrics, request IDs, 429/5xx rates, failed and stale jobs, worker heartbeats, quota, certificate expiry and disk use. Redact text, authorization headers, cookies and signed URLs. Test a worker restart and a host reboot with persistent data.

## Backup and reversal

Block new traffic, drain jobs and allow for 310 seconds of worker shutdown grace. In Bash run the following maintenance drill with encrypted backup storage and restricted file permissions.

```bash
umask 077
docker compose stop api worker-collect worker-score worker-reports worker-topics reconciler
bash scripts/restore_drill.sh
docker compose start api worker-collect worker-score worker-reports worker-topics reconciler
```

Inspect failures before reopening traffic. Record the dump checksum, table counts and restore duration. Store encrypted copies off-host and test restore under a separate project. Preserve registry files and secrets independently. For rollback, keep traffic closed, restore the previous compatible application images and model pin, and use a verified pre-migration backup in an isolated database if the schema is incompatible. Reconcile queued work and check health and ownership before cutover. Never remove persistent volumes as a restart procedure.

## Verification boundary on 14 December 2026

Compose configuration passed. Engine access failed at //./pipe/docker_engine. Image builds, container startup, health checks, proxy, volume restart, the Compose restore drill and staging checks above remain open. A native PostgreSQL restore was exercised separately. No external deployment was performed.
