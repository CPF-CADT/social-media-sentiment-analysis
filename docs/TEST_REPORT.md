# Full-stack verification

## Release review, 14 December 2026

| Verification | Observed result |
|---|---|
| Python with CI_INTEGRATION=1, migrated PostgreSQL 16, Redis and RQ | 44 passed and 63 subtests passed. One Starlette TestClient deprecation warning |
| Vitest | 36 passed across 8 files |
| Chrome against native services | 2 session and CSV cases plus 1 isolated admin case passed |
| Recorded API fixtures | 7 Chrome cases passed including accessibility checks |
| Demo transport | 2 separate cases passed |
| Static checks | Both TypeScript projects, selected Ruff fatal rules, schema mypy and contract regeneration passed |
| Production | Vite API build passed, demo marker scan empty. Earlier forced mock build was rejected |
| Advisory checks | Bun high threshold checked 298 packages. Neither runtime lock returned known findings in pip-audit. CPU torch version normalized for lookup. No image scan |
| Compose | Configuration passed. Engine unavailable |

The initial database launch raced recovery. The rerun waited for SQL readiness. Concurrent logins also produced HTTP 429 during the first admin attempt. Isolated execution passed before and after adding one bounded retry. Rate limits and success assertions remain enabled. The successful report and scoring checks use controlled outputs. They provide no accuracy evidence.

## Historical notes

The current review supersedes earlier counts, environment observations and procedures.

## API-mode rerun · 13 December 2026

| Scope | Result |
|---|---|
| pytest tests with CI_INTEGRATION=1 and isolated migrated PostgreSQL 16.16 and Redis | 35 passed, 63 subtests passed. Starlette warns about TestClient's httpx dependency |
| Vitest | 34 passed across eight files. jsdom logged its canvas getContext limitation |
| TypeScript app and e2e, Vite API build | Passed |
| Chrome live-csv.spec.ts and session.spec.ts | 2 passed in 24.9 seconds. No interception or prediction fixture |
| Verified model, approved YouTube, Docker Compose | Blocked |

For reproduction, run backend.generate and alembic upgrade head against disposable services. Run integration pytest separately from continuous workers because it manually drains isolated queues. Start the actual API, inference service, dispatcher and workers for Playwright. Use APP_MODE=production, YOUTUBE_APPROVED=false, no auto-user, VITE_DATA_MODE=api and matching ORIGIN and PLAYWRIGHT_BASE_URL. Set REAL_STACK=1 and run Playwright against e2e/live-csv.spec.ts and e2e/session.spec.ts for the no-model case. Use live-csv alone for the verified model case. That unexecuted branch checks scoring, aggregate consistency, paginated English comments, feedback, repeat scoring, comparison and report download. The independent tests/real_csv_acceptance.py needs the approved file, hash, mapping and version.

The tests/test_live.py success fixture mocks inference and its model guard. Its Redis and database writes establish plumbing only. test_health.py simulates stale and restored workers, Redis and database failure, loading and verification mismatch. Real Redis queue loss and redispatch ran in test_live.py. Demo and recorded YouTube suites were excluded from the live count.

## Earlier review and supporting notes

## Stabilization rerun

The isolated Windows harness ran Alembic and pytest against PostgreSQL 16 and Redis 7 with the updated API dependencies. **33 tests passed** with 63 nested subtests and one Starlette TestClient deprecation warning. The live service test compares a persisted label count to the run summary and validates CSV and PDF downloads using an explicit scoring double. The Redis limiter, malformed uploads, production override policy, overlap and snapshot checks are included. After strengthening the administrator override regression, all seven tests in test_more.py passed separately. These are included in the 33.

Chrome passed one API session, two isolated demo journeys and seven fixture journeys. TypeScript passed. A concurrent Vitest run failed to start one worker after 30 passing tests. Repeating the same command after Chrome exited passed all 34 tests in eight files in 37.67 seconds. The jsdom canvas warning remains. This gives 77 distinct passing tests across the three suites. See the baseline below for fixture boundaries.

Offline ML component checks and limitations are in INFERENCE_BENCHMARK.md. Dependency audits are in SECURITY_REVIEW.md. Ruff E9,F63,F7,F82 and YAML parsing passed. Docker was unavailable. No independent gold evaluation or real-model CSV workflow ran. The opt-in tests/real_csv_acceptance.py is intentionally separate from the default suite.

The repeat API production build succeeded in 28.62 seconds and the marker check passed. A truncated PowerShell pipeline initially misreported the negative build. Capturing the full output and process exit code confirmed that VITE_DATA_MODE=mock exited 1 with the expected production refusal.

## Earlier integration baseline

Local Windows run on isolated services. No deployment or live collection.

| Check | Actual outcome |
| --- | --- |
| Python 3.12, Alembic upgrade head, CI_INTEGRATION=1 python -m pytest tests -q | 28 passed, no skips, one Starlette/httpx deprecation warning. PostgreSQL 16 and Redis 7.4 integration enabled |
| tests/test_live.py | Real database, Redis and RQ SimpleWorker. CSV through dashboard, feedback, PDF retrieval and account deletion with explicit sentiment double |
| tests/test_transport.py and tests/test_exports.py | Method/path inventory, generated contracts, multipart, export and retry checks. Isolated tests also use database doubles |
| Bun 1.4.5 frozen install and bun audit --audit-level=high | Install succeeded and audit reported no vulnerabilities |
| bun run lint and bun run test --pool=threads --maxWorkers=1 | TypeScript passed, 34 tests passed across 8 files. jsdom warned about canvas support |
| bun run build | API build succeeded. No checked mock markers in built JS. Explicit mock production build rejected as intended |
| Playwright demo.spec.ts | 2 passed. Developer user and administrator with mock transport |
| Playwright session.spec.ts | 1 passed. Vite, FastAPI, PostgreSQL and Redis with no model. Includes cookie reload, logout, role visibility, unavailable prediction, narrow viewport and login axe check |
| Playwright creator-insights.spec.ts | 7 passed in 2 minutes. Registration, onboarding, two URL submissions, progress, detail, positive filter, feedback, comparison, report request, Reports navigation and logout. No serious or critical axe findings at tested checkpoints |
| Configuration | Compose and two workflow YAML files parsed. Git diff whitespace check passed for tracked changes |

The seven-journey suite uses tests/browser_fixture.py with synthetic YouTube responses and predictions. It executes worker functions in a test thread. RQ is checked separately. The suite does not exercise every action named in the exported test titles, particularly historical switching, topic evidence and mixed-model caveats. The final run corrected ambiguous case-insensitive status matching and waited for route-backed filter and selection updates. See .github/workflows/backend.yml for reproduction against disposable services only.

Docker, hosted CI, live YouTube, trusted scoring, real accuracy and latency, full accessibility, security and load acceptance remain unverified. See ACCEPTANCE_MATRIX.md for scope.

