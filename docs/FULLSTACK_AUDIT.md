# Creator Insights integration audit

## Release review, 14 December 2026

The [matrix](ACCEPTANCE_MATRIX.md) maps 18 functional areas and 58 operations to their handlers and storage. Production uses the HTTP transport and generated contracts. Regeneration left no diff. No demo session or seed markers were found in the API build. The existing backend, SQL persistence, RQ and resident inference service remain the integration path.

The highest-risk boundaries were tested separately. Unavailable inference preserves imported comments and produces an explicit failed run. Ownership and role checks protect data. A controlled scorer exercises the success path through real SQL and workers. Native health and backup checks passed. Open release gates are listed in [handover](FINAL_HANDOVER.md).

## Historical notes

The current review supersedes earlier counts, environment observations and procedures.

## Runtime traced on 13 December 2026

```mermaid
flowchart LR
  Browser[React and TanStack Query] --> Gateway[Vite locally or Nginx in Compose]
  Gateway -->|/api/v1| API[FastAPI backend.main]
  Gateway -->|static files| UI[Frontend image]
  Migration[Alembic initial.py and initial.sql] --> DB[(PostgreSQL 16)]
  API --> DB
  API -->|rate limits and health| Cache[(Redis)]
  API -->|authorized validation| YT[YouTube Data API]
  Dispatcher[backend.worker reconciler] -->|claim tasks| DB
  Dispatcher -->|enqueue and heartbeat| Cache
  Cache --> RQ[collect / score / topics / reports]
  RQ -->|leases, events, predictions, exports| DB
  RQ -->|collect| YT
  API -->|metadata and Try Model| ML[Private FastAPI inference]
  RQ -->|predict or embed| ML
  ML --> Registry[Read-only registry and offline snapshots]
```

[All 58 operations](ACCEPTANCE_MATRIX.md) · [HTTP evidence](API_INTEGRATION_REPORT.md) · [Release blockers](RELEASE_READINESS.md)

The original port 8080 preview disabled YouTube and had no inference process. Its reconciler logged FileNotFoundError after dispatch because /tmp was absent. The isolated stack ran the same application with production data mode, development cookies, separate PostgreSQL and Redis, one SimpleWorker listening on four queues, the dispatcher and a separate inference process. The original preview and research files were left intact. Compose separates workers and keeps inference on a private network. Its API container uses liveness so missing artifacts need not take the UI down.

SQLAlchemy Core uses psycopg and bound SQL. Alembic creates owner relationships and task, membership, prediction and idempotency constraints. Import commit stores normalized comments, a membership snapshot, a run, its event and a task together. The dispatcher reoffers missing queued work after two minutes and recovers stale running leases after five. Worker writes check the lease and cancellation. Scoring checks the pinned version against the verified active model. Finalization stores summary and trend and advances the latest completed pointer. Dashboard, Explorer, comparison and reports read persisted data. Finite publication windows exclude undated comments. All time includes them.

Under /api/v1, use /health/live for process liveness, /health/ready for core readiness and /health for details. Core dependency failure gives readiness 503. Reduced capability returns 200 degraded. CSV analysis_ready requires PostgreSQL, Redis, a recent dispatcher heartbeat, a score worker and the verified resident model. Each RQ queue is checked independently against worker heartbeats. YouTube configuration does not establish reachability or a user's grant. Authorized validation checks metadata and comment access. No background YouTube probe spends quota.

## Earlier review and supporting notes

The M7–M10 review confirmed that the earlier 72 checks included demo and synthetic workflows. The CSV browser-to-real-model journey and Docker recovery were never established. The local research CSV headers do not establish independent video splits. Review RELEASE_READINESS.md and MODEL_VERIFICATION_REPORT.md before provisioning.

The integration started on feature/creator-insights-backend at dafdf21. README.md already had edits and the uncommitted backend, deployment, contracts, frontend, docs, ml, inference_service, infra, perf, tests and notebooks/eda.ipynb were preserved. No branch merge, clean, reset or deletion of research data. See BACKEND_AUDIT.md for the Git and model inventory. The original root app.py still serves the prototype and is outside the deployment path.

## Evidence and precedence

The full backend master document contains the technical lead blueprint in Appendix A and the UI master in Appendix B. The standalone technical lead filename was absent. The frontend copy of the UI prompt is under frontend/public/assets/aistudio/Creator_Insights_AI_Studio_Master_Prompt__2__40c59230.md. The public folder contained only AI Studio prompts, so Vite public copying is disabled. Reviewed frontend/README.md and frontend/docs/{FRONTEND_AUDIT,FRONTEND_HANDOFF,API_CONTRACT_NOTES,ACCEPTANCE_MATRIX}. Their original test counts, npm instructions, provisional model threshold and development assumptions are historical. Use the root acceptance matrix and generated wire definitions. The independent human gold minimum is 1,500.

## Findings

The export contains React pages for the requested flows, HashRouter lazy routes, QueryClient, a memory auth store, a scenario transport, MSW/Vitest and browser specs. The earlier five-page audit describes an older revision. The export has bun.lock v2, no installed modules initially, no local .env and a default API mode. An AI Studio preview without an API proxy can receive HTML for health and refresh. This exact hosted failure could not be reproduced remotely. Local inspection identified concrete failures independent of hosting.

- The bootstrap previously accepted invalid JSON success and treated any refresh error as a signed-out session. The HTTP client omitted the required CSRF header in two paths. The demo preselected an identity and the unauthorized scenario remained active after signing in.
- Browser returns accepted protocol-relative paths, and query cache clearing depended on an explicit sign-out. The account deletion form verified an email but omitted it from the request.
- Historical comparisons displayed the latest metadata, and the CSV wizard offered unrelated YouTube destinations. No-model metadata can be null. Frontend had no generated types. Tests expected a working demo despite default API mode.
- The stack lacked a frontend image and single-origin proxy. Google AI and unused Express packages were present. Playwright imports existed without installed test dependencies. Standalone production and demo need different builds.
- The ignored local joblib has no trusted manifest. Nothing authorizes loading or publishing its weights. No independent gold set, live YouTube approval, OAuth ownership verifier or permission to deploy was supplied.

Backend service code, DDL, tests and deployment previously documented as untested have been reassessed in TEST_REPORT.md. Development-only service binaries, dependency caches, isolated PostgreSQL clusters and test logs are under ignored output/. These are outside the deliverable images.
