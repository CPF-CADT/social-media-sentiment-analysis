# Creator Insights release candidate · 14 December 2026

**Decision — ready for isolated staging with analysis disabled.** The application can accept and retain CSV data while waiting for the ML delivery. A successful scored release requires independent qualification. Public hosting and live YouTube remain on hold.

## What ships

- Session authentication, onboarding, settings, owner isolation and role checks. Admin views cover users, jobs, health, feedback, audit and model management.
- URL validation and grant enforcement, CSV preview and mapping, duplicate handling, stored comments, video management, queued processing, progress, retry and cancellation.
- Model adapter, registry, single and batch APIs, health and explicit unavailable responses. Dashboard, explorer, comparison, trends, topics, recommendations and feedback use stored results.
- Asynchronous CSV and PDF generation, report history and signed file access. API builds exclude demo transport. The [acceptance matrix](ACCEPTANCE_MATRIX.md) distinguishes real operations, controlled results and outstanding evidence across 18 areas.

## Evidence and limitations

PostgreSQL 16, migrations, Redis, a native RQ worker subscribed to all four queues, reconciler, API, inference and frontend proxy ran together. Native health showed database, Redis, reconciler and queues healthy. Inference reported artifact_missing and YouTube required authorization. No model was loaded. One native worker does not verify separate container scheduling.

The [test report](TEST_REPORT.md) records 44 Python tests plus 63 subtests, 36 frontend tests, three live Chrome cases, seven recorded API cases and two demo cases. Scored summaries, persisted predictions, feedback and report bytes were tested with a controlled scorer. Real model quality and live collection remain unverified. A native cold backup restored on an isolated PostgreSQL instance at revision 001 with matching counts of 6 users, 4 comments, 4 runs, 4 tasks and zero predictions. Archive SHA-256 was 61c54c37fd2b6cdd736550dd758cf41373b0a6ffa151ff88c9f806b479d86a43.

## Files to review

| Area | Main implementation and evidence |
|---|---|
| API and workers | backend/auth.py, cli.py, container.py, core.py, models_api.py, ops.py, reports.py, runtime.py, topics.py, worker.py, youtube.py |
| Inference | inference_service/package.py, predictor.py, main.py, ml/package_model.py, contracts/model-package.schema.json |
| Browser | frontend/src/api transports, client and settings types, AppLayout, Admin, History, ModelHealth, Reports, VideoDetail and CommentExplorer pages |
| Tests | tests/test_package.py, test_live.py, test_flow.py, frontend/e2e, httpTransport.test.ts |
| Operations | docker-compose.yml, .env.example, .github/workflows/backend.yml, scripts/restore_drill.sh and the release documents in docs |

These paths span the integrated baseline and this finishing pass. The latter extends the release archive, admin login handling, database coverage and documentation. Keep credentials, user backups, datasets and model binaries outside the candidate.

## Startup and release order

1. On a clean local Docker host run `docker compose config -q`, `docker compose up -d --build`, `docker compose ps -a` and `docker compose logs --tail=100`. Visit http://localhost:8080/api/v1/health and http://localhost:8080. For hosting, configure protected production values **before first boot** following the [hosting checklist](HOSTING_CHECKLIST.md). Docker Engine was unreachable on the audit machine. Repeat the build, container health, proxy, restart and restore drills there.
2. Obtain the versioned package and independent evaluation evidence. Follow the [integration guide](MODEL_INTEGRATION_GUIDE.md) to verify, register, evaluate, activate and smoke-test. The team's reported 88% remains unverified. No training or external inference was performed.
3. Run approved CSV acceptance and verify scoring through both exports. Separately secure YouTube grants and retention approval before enabling collection. Complete [UAT](UAT_REPORT.md), staging load checks and operator sign-off before opening traffic.

See [API evidence](API_INTEGRATION_REPORT.md), [audit](FULLSTACK_AUDIT.md), [model status](MODEL_VERIFICATION_REPORT.md), [deployment](DEPLOYMENT_GUIDE.md) and [release decision](RELEASE_READINESS.md).
