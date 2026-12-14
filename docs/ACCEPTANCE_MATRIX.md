# Full-stack acceptance matrix

## Private FastText acceptance, 14 December 2026

F marks successful real inference in a private test environment with provisional-fasttext-repro-20261214-01. Earlier controlled checks are retained separately. These results supersede prior missing-model limits for private staging only.

| Workflow | Observed evidence |
|---|---|
| Registration and activation | Candidate registered, private admin activation audited, verified flag false |
| Try the Model | Chrome submitted an English sentence. API single and batch agreed within tolerance, probabilities normalized, Japanese returned unsupported_language without a label |
| Import and retry | Run 4eb98b2c-ab8e-4314-b89f-ad37b567ae73 failed MODEL_UNAVAILABLE before activation. Retry 2c1a7c3e-c142-4157-a9e5-65392d7b6c54 scored all 16 retained comments after service restart |
| Processing and dashboard | RQ processed both CSVs. PostgreSQL version-filtered counts matched the dashboard with 16 positive and 16 negative. The two authored sets used repeated phrases with differing episode numbers to exercise clustering |
| Explorer and comparison | Browser opened scored comments, compared the two videos and displayed sentiment breakdown. API accepted feedback. Second run d653e98a-c5fd-4fa7-bf8c-13fabb239d73 |
| Topics and recommendations | Two successful /v1/embed calls. One topic per dataset. R2 on the positive topic linked five evidence comments. No applicable rule on the other dataset |
| Reports | Downloaded 16-row CSV and PDF (6,576 and 1,955 bytes). Separate three-row CSV acceptance verified signed downloads, row count and PDF header and trailer |
| Regression | 45 backend tests, 63 subtests, 36 frontend tests, seven fixture journeys, two demo journeys, one unavailable session, live CSV, private creator and admin browser cases passed. Concurrent logins initially hit 429. A bounded retry preserves limits |

## Endpoint evidence · 14 December 2026

Each row describes the successful contract. The last column records what was exercised. R followed by HTTP status means verified with the real backend for that response only. D means verified with test doubles only. I means implemented but not verified here. B means blocked by external prerequisites. N means not implemented. These codes supersede earlier acceptance claims below. The [generated inventory](../contracts/ENDPOINTS.md) supplies path, query, cookie and header parameters and [OpenAPI](../contracts/openapi.json) specifies fields. Error responses use ApiError. File navigation returns bytes.

R records native or PostgreSQL-backed exercise. P marks real SQL and HTTP handling with controlled predictions. D includes fixture services. Admin controls were exercised on disposable users. YouTube validation covers format, duplicates and denied authorization only. Live collection remains blocked. Private scoring is covered above. No production override was used.

| Frontend | Method and endpoint | Body → expected success | Backend | Database or operation | Evidence |
|---|---|---|---|---|---|
| Admin | `GET /api/v1/admin/feedback` | `void` → 200 `Page_ReviewItem_` | ops | users, analysis_runs, tasks, feedback, audit_log, YouTube quota and Redis | R200/403 |
| Admin | `PATCH /api/v1/admin/feedback/{id}` | `Review` → 200 `ReviewItem` | ops | users, analysis_runs, tasks, feedback, audit_log, YouTube quota and Redis | P200 |
| Admin | `GET /api/v1/admin/models` | `void` → 200 `Page_Registered_` | models_api | Read registry and evaluations, activate under lock and audit | R200 |
| Admin | `POST /api/v1/admin/models/{id}/activate` | `Activate` → 200 `Activation` | models_api | Read registry and evaluations, activate under lock and audit | D, F200 |
| Admin | `GET /api/v1/admin/overview` | `void` → 200 `Overview` | ops | users, analysis_runs, tasks, feedback, audit_log, YouTube quota and Redis | R200 |
| Admin | `GET /api/v1/admin/runs` | `void` → 200 `Page_AdminRun_` | ops | users, analysis_runs, tasks, feedback, audit_log, YouTube quota and Redis | R200 |
| Admin | `POST /api/v1/admin/runs/{id}/requeue` | `void` → 202 `RunBrief` | ops | users, analysis_runs, tasks, feedback, audit_log, YouTube quota and Redis | R202/409 |
| Admin | `GET /api/v1/admin/users` | `void` → 200 `Page_User_` | ops | users, analysis_runs, tasks, feedback, audit_log, YouTube quota and Redis | R200/403 |
| Admin | `PATCH /api/v1/admin/users/{id}` | `Manage` → 200 `User` | ops | users, analysis_runs, tasks, feedback, audit_log, YouTube quota and Redis | R200 |
| Analytics | `GET /api/v1/analytics/trend` | `void` → 200 `Analytics` | analytics | Read latest completed runs, comments and predictions | R200 |
| Login, Register, AuthGuard | `POST /api/v1/auth/login` | `Login` → 200 `Session` | auth | Read users, issue or rotate refresh_tokens, record audit_log, throttle in Redis | R200 |
| Login, Register, AuthGuard | `POST /api/v1/auth/logout` | `void` → 204 `void` | auth | Read users, issue or rotate refresh_tokens, record audit_log, throttle in Redis | R204 |
| Login, Register, AuthGuard | `POST /api/v1/auth/refresh` | `void` → 200 `Session` | auth | Read users, issue or rotate refresh_tokens, record audit_log, throttle in Redis | R200/401/403 |
| Login, Register, AuthGuard | `POST /api/v1/auth/register` | `Register` → 200 `Session` | auth | Read users, issue or rotate refresh_tokens, record audit_log, throttle in Redis | R200 |
| Compare | `GET /api/v1/compare` | `void` → 200 `Comparison` | analytics | Read completed analysis_runs, videos, tasks and summaries | D, F200 |
| Overview | `GET /api/v1/dashboard` | `void` → 200 `Dashboard` | analytics | Read user_settings, videos, analysis_runs, comments and predictions | R200, F200 |
| AppLayout, Model & Health | `GET /api/v1/health` | `void` → 200 `Health` | ops | Read model_versions, model_evaluations, Redis, RQ and inference | R200 |
| AppLayout, Model & Health | `GET /api/v1/health/live` | `void` → 200 `Record<string, boolean>` | core | Process only | R200 |
| AppLayout, Model & Health | `GET /api/v1/health/ready` | `void` → 200 `Readiness` | ops | Read model_versions, model_evaluations, Redis, RQ and inference | R200 |
| Add Videos CSV | `POST /api/v1/imports` | `{ "file": Blob; "title"?: string; "video_id"?: string; }` → 201 `Preview` | ingest | Stage imports, commit videos, comments, members, analysis_runs, tasks, requests and run_events | R201 |
| Add Videos CSV | `POST /api/v1/imports/{id}/commit` | `void` → 202 `RunBrief` | ingest | Stage imports, commit videos, comments, members, analysis_runs, tasks, requests and run_events | R202 |
| Add Videos CSV | `PATCH /api/v1/imports/{id}/mapping` | `Mapping` → 200 `ValidationCounts` | ingest | Stage imports, commit videos, comments, members, analysis_runs, tasks, requests and run_events | R200 |
| Settings, onboarding, AuthGuard | `DELETE /api/v1/me` | `Confirm` → 204 `void` | auth | Read or modify users and user_settings, remove account data on DELETE | R204 |
| Settings, onboarding, AuthGuard | `GET /api/v1/me` | `void` → 200 `AuthUser` | auth | Read or modify users and user_settings, remove account data on DELETE | R200/401 |
| Settings, onboarding, AuthGuard | `PATCH /api/v1/me` | `Profile` → 200 `AuthUser` | auth | Read or modify users and user_settings, remove account data on DELETE | R200 |
| Settings, onboarding, AuthGuard | `GET /api/v1/me/settings` | `void` → 200 `Settings` | auth | Read or modify users and user_settings, remove account data on DELETE | R200 |
| Settings, onboarding, AuthGuard | `PATCH /api/v1/me/settings` | `Settings` → 200 `Settings` | auth | Read or modify users and user_settings, remove account data on DELETE | R200 |
| Model & Health | `GET /api/v1/model` | `void` → 200 `Model` | models_api | Read model_versions and model_evaluations | R200 |
| Try Model | `POST /api/v1/predict` | `Single` → 200 `Result` | models_api | Check active version and settings, call inference, enqueue or read tasks for jobs | R503, F200 |
| Try Model | `POST /api/v1/predict/batch` | `Batch` → 200 `Results` | models_api | Check active version and settings, call inference, enqueue or read tasks for jobs | R503, F200 |
| Try Model | `POST /api/v1/predict/jobs` | `Bulk` → 202 `Job` | models_api | Check active version and settings, call inference, enqueue or read tasks for jobs | R503 |
| Try Model | `GET /api/v1/predict/jobs/{id}` | `void` → 200 `Job` | models_api | Check active version and settings, call inference, enqueue or read tasks for jobs | B |
| Comment Explorer | `DELETE /api/v1/predictions/{id}/feedback` | `void` → 204 `void` | analytics | Check ownership through predictions and analysis_runs, modify feedback | P204 |
| Comment Explorer | `POST /api/v1/predictions/{id}/feedback` | `Suggest` → 201 `Feedback` | analytics | Check ownership through predictions and analysis_runs, modify feedback | P201, F201 |
| Reports and report dialog | `GET /api/v1/reports` | `void` → 200 `Page_Report_` | reports | Read or enqueue tasks, load run summaries and predictions, validate report cookie via refresh_tokens | R200, F200 |
| Reports and report dialog | `POST /api/v1/reports` | `Export` → 202 `Report` | reports | Read or enqueue tasks, load run summaries and predictions, validate report cookie via refresh_tokens | R409, P202, F202 |
| Reports and report dialog | `GET /api/v1/reports/{id}` | `void` → 200 `Report` | reports | Read or enqueue tasks, load run summaries and predictions, validate report cookie via refresh_tokens | P200, F200 |
| Reports and report dialog | `GET /api/v1/reports/{id}/download` | `void` → 200 `Download` | reports | Read or enqueue tasks, load run summaries and predictions, validate report cookie via refresh_tokens | P200, F200 |
| Reports and report dialog | `GET /api/v1/reports/{id}/file` | `void` → 200 `CSV or PDF bytes` | reports | Read or enqueue tasks, load run summaries and predictions, validate report cookie via refresh_tokens | P200, F200 |
| History, Video Detail, Add Videos | `GET /api/v1/runs` | `void` → 200 `Page_RunBrief_` | ingest | Read analysis_runs and run_events, mutate runs and tasks on cancel or retry | R200 |
| History, Video Detail, Add Videos | `GET /api/v1/runs/{id}` | `void` → 200 `RunBrief` | ingest | Read analysis_runs and run_events, mutate runs and tasks on cancel or retry | R200/404 |
| History, Video Detail, Add Videos | `POST /api/v1/runs/{id}/cancel` | `void` → 202 `RunBrief` | ingest | Read analysis_runs and run_events, mutate runs and tasks on cancel or retry | R202 |
| History, Video Detail, Add Videos | `GET /api/v1/runs/{id}/events` | `void` → 200 `Events` | ingest | Read analysis_runs and run_events, mutate runs and tasks on cancel or retry | R200 |
| History, Video Detail, Add Videos | `GET /api/v1/runs/{id}/recommendations` | `void` → 200 `Recommendations` | analytics | Read analysis_runs and predictions, enqueue or read topics tasks | D, F200 |
| History, Video Detail, Add Videos | `POST /api/v1/runs/{id}/retry` | `void` → 202 `RunBrief` | ingest | Read analysis_runs and run_events, mutate runs and tasks on cancel or retry | R202 |
| History, Video Detail, Add Videos | `GET /api/v1/runs/{id}/summary` | `void` → 200 `SentimentSummary` | analytics | Read analysis_runs and predictions, enqueue or read topics tasks | R409, P200, F200 |
| History, Video Detail, Add Videos | `GET /api/v1/runs/{id}/topics` | `void` → 200 `Topics` | analytics | Read analysis_runs and predictions, enqueue or read topics tasks | D, F200 |
| History, Video Detail, Add Videos | `POST /api/v1/runs/{id}/topics` | `void` → 202 `Topics` | analytics | Read analysis_runs and predictions, enqueue or read topics tasks | D, F202 |
| History, Video Detail, Add Videos | `GET /api/v1/runs/{id}/trend` | `void` → 200 `TrendResponse` | analytics | Read analysis_runs and predictions, enqueue or read topics tasks | D |
| My Videos, Add Videos, Video Detail | `GET /api/v1/videos` | `void` → 200 `Page_VideoSummary_` | ingest | Read or update videos, analysis_runs, tasks and requests | R200 |
| My Videos, Add Videos, Video Detail | `POST /api/v1/videos` | `Submit` → 202 `Submission` | ingest | Read or update videos, analysis_runs, tasks and requests | B |
| Add Videos | `POST /api/v1/videos/validate` | `URLs` → 200 `Validations` | ingest + youtube | Check owner videos and grants before quota reservation | R200 |
| Add Videos | `DELETE /api/v1/videos/{id}` | `void` → 204 `void` | ingest | Read or update videos, analysis_runs, tasks and requests | R204 |
| Add Videos | `GET /api/v1/videos/{id}` | `void` → 200 `VideoDetail` | ingest | Read or update videos, analysis_runs, tasks and requests | R200 |
| Comment Explorer | `GET /api/v1/videos/{id}/comments` | `void` → 200 `Page_CommentItem_` | analytics | Read videos, analysis_runs, comments, predictions and feedback | R409, P200, F200 |
| My Videos, Video Detail | `POST /api/v1/videos/{id}/restore` | `void` → 200 `VideoSummary` | ingest | Read or update videos, analysis_runs, tasks and requests | R200 |
| My Videos, Video Detail | `POST /api/v1/videos/{id}/runs` | `Reanalysis` → 202 `RunBrief` | ingest | Read or update videos, analysis_runs, tasks and requests | D |
| Operators | `GET /metrics` | `void` → 200 `string` | ops | Read queue, quota, run and latency aggregates | R200 |

## Earlier review and supporting notes

Local means verified only for the named checks with test doubles where identified. Implemented means code present, full acceptance unverified. Blocked means missing outside prerequisites. Screen evidence follows the backend matrix. [Test details](TEST_REPORT.md) and [contract inventory](../contracts/ENDPOINTS.md).

| Appendix A | Status and evidence |
| --- | --- |
| AC-1 | Partial. Empty state logic uses nulls, test_uncertainty and test_health_model. Fresh-stack page audit pending. |
| AC-2 | Backend has no implicit mocks. Browser unavailable state checked for prediction. |
| AC-3 | Local deterministic regeneration and test_schema. GitHub CI unexecuted. |
| AC-4 | Local prediction FK and version constraints exercised by test_flow. PostgreSQL migration passed. |
| AC-5 | Local test_flow checks history across reanalysis and erasure. |
| AC-6 | Partial. test_flow, test_cancel, test_async_and_expiry, test_isolation and test_roles cover representative denials. Exhaustive two-user matrix outstanding. |
| AC-7 | Local stale lease and duplicate-page fixtures. Actual worker kill, lock races and Redis loss remain unverified. |
| AC-8 | Local test_pages_quota_and_retry. Simulated upstream quota and manual resume. PT midnight rollover still needs live verification. |
| AC-9 | Local test_detailed with explicit predictor double. Four real cleaner and language smoke inputs passed. Representative quality and sentiment remain unverified. |
| AC-10 | Local test_gate, test_admin_gate_and_audit and test_health_model. Independent verification blocked. |
| AC-11 | Partial. Working-source secret scan and dependency checks in SECURITY_REVIEW.md. Git history and deployed logs pending. |
| AC-12 | Partial axe checks. Manual keyboard and screen-reader audit pending. |
| AC-13 | Unverified. perf/api.js probe supplied. No million-row database or timing result. |

## Backlog and milestones

| Requirement | Delivery and remaining work |
| --- | --- |
| M0 R-01,06,07 | Baseline and contracts generated. Historical scripts and branches left intact by design. Production API independent of prototype. No demo analytics fixtures in serving code. |
| M1 R-09,13 | DDL, auth, profile, settings, owner scope and audits. Local sessions, reuse and role tests pass. Real migrations and session checks passed. Sliding windows only, no exponential login backoff. |
| M2 R-02–05 | Sampling, independent evaluation math, frozen training, manifest packaging, private service, admin gate, benchmark command and playground. Local ordering, unavailable, math and gate checks. Actual training, trusted service and gold metrics blocked. No private artifact CI gate or golden prediction suite. |
| M3 R-08,10,11,14 | URL policy, quota, history, full-membership reanalysis, durable RQ dispatch and CSV. Local recorded HTTP doubles, controller and checkpoint tests. Native multipart and RQ tests passed. No licensed live run. |
| M4 R-12,15–18 | Explorer, summaries, trends, feedback, compare, topic job, evidence rules, report jobs and signed links. Local flow and keyword tests. KMeans only. R1–R5 read-time evaluation. PDF rendering verified. Full rule coverage and large-scale query performance unverified. No trigram search or streaming report writer. |
| M5 R-19,20,22 | Admin, health, metrics, retention, CI and Compose. Manual source candidate packaging configured. Terraform storage draft only. No automated backups, public TLS deployment, verified OAuth, email provider, automatic upstream polling or infrastructure deployment. |
| M6 R-21 | Local suite and handoff complete within listed scope. Local service and browser evidence below. Load, security, fuzzing and exhaustive payload verification outstanding. |

## Screen and business acceptance

Page stems refer to frontend/src/pages/*Page.tsx. Service filenames refer to backend. Browser fixtures use synthetic content and predictions. See TEST_REPORT.md for the scope of live tests.

| Requirement | Implementation | Evidence and limits |
| --- | --- | --- |
| 1 Authentication | Login, Register, auth.py | Verified real browser session, reload and logout. Email provider pending |
| 2 Onboarding | Register, auth.py | Browser registration and skip flow. Full preferences matrix pending |
| 3 Dashboard | Overview, analytics.py | test_live checks persisted counts with prediction double. Scale pending |
| 4 YouTube | AddVideos, youtube.py, ingest.py | Fixture browser submission and completion. Live access blocked |
| 5 CSV | AddVideos, ingest.py | Multipart, malformed file rejection, Redis requeue and real RQ verified. Private scoring passed |
| 6 Videos | Videos, ingest.py | Fixture list and detail navigation. Full UI management matrix pending |
| 7 Video Detail | VideoDetail, analytics.py | Fixture browser rendering and backend run history. Historical UI switching unverified |
| 8 Explorer | CommentExplorer, analytics.py | Browser positive filter and feedback with fixtures. Large searches untested |
| 9 Analytics | Analytics, analytics.py | Summary checks with doubles. Advanced chart interactions unverified |
| 10 Comparison | Compare, analytics.py | Two-run fixture comparison passed in Chrome. Mixed-version UI coverage pending |
| 11 Playground | TryModel, models_api.py | Live private single and batch passed alongside unavailable response |
| 12 History | History, worker.py | Cancellation, retry and RQ checks. Crash recovery drills pending |
| 13 Reports | Reports, reports.py | Browser queue navigation, CSV and PDF checks, real PDF download. Large exports untested |
| 14 Feedback | CommentExplorer, analytics.py | Browser submission with fixture comments and persisted API feedback |
| 15 Topics and recommendations | VideoDetail, topics.py, analytics.py | Keyword checks. Complete rule and evidence drill-down coverage pending |
| 16 Settings | Settings, auth.py | Account erasure tested. Browser profile and settings persisted across reload |
| 17 Model and health | ModelHealth, models_api.py, ops.py | Gate and unavailable checks. Trusted model and independent evaluation blocked |
| 18 Administration | Admin, ops.py | Live role denial, disable, enable and token invalidation passed. SQL feedback review and requeue passed. Qualified activation pending |
