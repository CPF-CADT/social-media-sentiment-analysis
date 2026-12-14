# Frontend and API reconciliation

## Release review, 14 December 2026

The API-mode browser used /api/v1 through a local proxy. POST /imports returned 201 (request 1dfc736c-b4be-4c11-ac65-3ded3efc4591), PATCH mapping returned 200 (06b3420f-edfe-414d-bc70-527775783dba), and commit returned 202 (67d992e0-2d96-4a78-b8c7-4d2cfa4157b8). Repeating the commit reused the run. RQ task d690fc8f-8901-4fcc-87a5-c8107c7a03ac reached the unavailable-model path. History exposed the failure, retry and cancellation.

Admin list requests succeeded for an administrator. A regular user received 403. Both management PATCH requests returned 200 and invalidated the subject's old token. SQL-backed tests used controlled predictions for report submission, paginated listing, signed downloads and attachment validation. See the [endpoint inventory](ACCEPTANCE_MATRIX.md) for evidence limits.

## Historical notes

The current review supersedes earlier counts, environment observations and procedures.

## API-mode evidence · 13 December 2026

[Endpoint, schema, page and database matrix](ACCEPTANCE_MATRIX.md). Chrome used the same-origin Vite proxy on 127.0.0.1:3012, forwarding /api/v1 to FastAPI on 8012. The production bundle defaults to API mode. Local API_PROXY_TARGET selects the test port. Direct cross-origin browser access has no CORS middleware. Set ORIGIN exactly, including port. Nginx routes and body limits were inspected only.

Chrome responses in order, with query strings omitted and X-Request-ID retained. The initial refresh is anonymous.

```text
GET /api/v1/health 200 8566491f-dcb4-4815-b2cd-6d28a42151eb
POST /api/v1/auth/refresh 401 f581c10b-6cc7-41e2-ab76-79af1d90c6f7
POST /api/v1/auth/register 200 a64f28bd-32ca-4094-bb1b-e76794b33875
GET /api/v1/me/settings 200 183bda0a-57ba-4773-980d-bb6b4d6ecec2
GET /api/v1/me 200 a2d63617-b906-4d50-8a27-bd99a65a1f25
GET /api/v1/dashboard 200 21df7255-4bb9-4993-87a7-c0c182a2605a
GET /api/v1/health 200 451e2b9a-6036-480a-abab-0aacf5662297
PATCH /api/v1/me 200 58557354-a0bc-4658-857a-89dd0392d6be
GET /api/v1/me 200 87c63c34-3800-4b43-8758-c7df74b83eb1
GET /api/v1/me 200 894eb1be-d3b3-4ada-9c51-84a14a50fa7b
GET /api/v1/runs 200 d82fd600-7707-444d-a388-238b0ec69caa
GET /api/v1/health 200 94d44608-fa02-4b79-a8d5-24f8fde7cc5f
POST /api/v1/videos/validate 200 d2a6d0c2-992d-4497-a9b7-3828de7c06a3
GET /api/v1/videos 200 15b004db-9e36-482b-b13e-88076aa365c7
POST /api/v1/imports 201 4b66f19a-82f3-4fe6-8a99-783419016896
PATCH /api/v1/imports/a5f2610b-56a4-48d8-baa0-b2aff4ab1ba2/mapping 200 84a2b6b1-5739-4f0b-a73d-c935f1df6fda
POST /api/v1/imports/a5f2610b-56a4-48d8-baa0-b2aff4ab1ba2/commit 202 f74d5ca8-e0db-4af5-804c-e572f92a336c
GET /api/v1/videos 200 8c3a71f4-616a-41ae-a2ad-b5c8641efc51
GET /api/v1/runs/87ae2210-dc89-481c-bf60-55f9b5ae7f1a 200 f772a54b-e844-4609-bbf4-c11b69c1fe4a
GET /api/v1/videos 200 84d9246d-0cab-434c-89b7-43a27078d9f3
POST /api/v1/runs/87ae2210-dc89-481c-bf60-55f9b5ae7f1a/retry 202 27d66b31-2d3e-4703-83d4-448bd100f50d
GET /api/v1/runs/97702d56-af2e-4545-9e98-174911769bc4 200 8d98a19f-e94d-4dcf-b744-237949a77729
GET /api/v1/videos 200 f4530877-9266-4df2-b24f-fd14ab49e5c6
GET /api/v1/model 200 10e0e1c8-8d4a-498c-b224-94062eb9f663
GET /api/v1/health 200 773b7fcd-59c3-43d2-bf23-4ed5339e3bdb
GET /api/v1/dashboard 200 cb0ffab0-4f6b-4ca3-9846-47d18aa1525e
```

Additional API access log and direct probe evidence through the same proxy follows. IDs are shortened. The session test expired one disposable token in SQL.

| Request | HTTP | Request ID prefix or source | Observation |
|---|---|---|---|
| POST auth/login | 200 | c146e680 | Account persisted |
| POST auth/refresh with wrong origin | 403 | ebf4fd3f | CSRF rejection |
| GET me, POST auth/refresh, GET me | 401, 200, 200 | d088c728, 28dc6b8f, c10d8b5e | Expiry and recovery |
| POST auth/logout | 204 | 7aef9fa3 | Session revoked |
| GET health/live and health/ready | 200, 200 | 8159bc6b, API log | Live and degraded |
| POST imports/{id}/commit replay | 202 | API log | Same key returned same run |
| GET runs/{id} by another account | 404 | API log | Owner isolation |
| POST runs/{retry}/cancel | 202 | API log | Cancelled in SQL and UI |
| GET runs/{id}/events, GET runs?limit=1&cursor=1 | 200, 200 | 6af8180a, 5a4cb46c | Timeline and second page |
| GET videos/{id}, GET videos/{id}/comments | 200, 409 | de1363b5, 227c8171 | Dataset saved, no completed analysis |
| GET analytics/trend | 200 | 81cf088b | No scored results |
| POST predict, predict/batch and predict/jobs | 503 each | API log, e7b6fd4c, 6b74ba90 | Missing model |
| GET reports, POST reports | 200, 409 | 5022d28a, 2a4297d7 | Empty list and rejected failed run |
| GET admin/users | 403 | 654d1135 | Non-admin blocked |

The transport sends an in-memory bearer token, rotates HttpOnly refresh cookies under Origin and X-CSRF checks and retries once after a shared refresh. Errors preserve request IDs and Retry-After. Generic proxy 503s use SERVICE_UNAVAILABLE. Health and automatic refresh have 15-second deadlines. Other fetches use 135 seconds and respect caller cancellation. Live timeout injection and simultaneous expiry were not tested. CSV commit stores a per-user key and fingerprint for one day. Page cursors are decimal offsets.

## Earlier review and supporting notes

Stabilization retained the public wire shapes. Production model overrides are disabled. Registry matching additionally requires training, snapshot and research digests. The separate real CSV acceptance check requires an active matching model and never substitutes a fixture. See UAT_REPORT.md.

[Operation list](../contracts/ENDPOINTS.md) · [OpenAPI](../contracts/openapi.json) · [Type definitions](../contracts/api-types.ts) · [Detailed transport notes](API_CONTRACT_NOTES.md)

Run python -m backend.generate from the root. This writes frontend/src/api/generated.ts from the same source as contracts/api-types.ts. TypeScript imports the generated base types, with optional fields for the explicit mock fixtures and screen projections under src/api. The retained settings-types.ts includes view-specific types. This is not a runtime response validator. tests/test_transport.py compares method/path pairs from the actual HTTP client against the contract and verifies byte equality. The two infrastructure-only exceptions to client RPCs are liveness and the session-bound file link opened by navigation. /metrics is operator-only.

| Area | Reconciliation |
| --- | --- |
| Authentication | Existing credentials include, in-memory bearer and rotated cookie architecture retained. Refresh and logout send X-CSRF 1. Startup distinguishes signed-out 401 from proxy failure. React reads the external session store synchronously. Owner changes clear cached queries. Email confirmation now reaches DELETE /me. |
| Preview | API mode remains default. The explicit dev:demo script opens the signed-out chooser. A simulated unauthorized session can sign in again. No automatic switch after network errors. Production refuses mock build mode. |
| Media | CSV destination list restricted to owned datasets. Backend is authoritative for import row identity and source permission. analyze=false allows added without a job. |
| History | Compare returns the selected run in each item. Model and date use the selected run. latest_completed_run_id remains selectable while a newer run processes. R5 is read from comparison results where present. |
| Analysis | Wire labels remain lowercase, UTC dates and fractions stay server-owned. Missing model, activation date and confidence remain nullable. Failed topic generation is an explicit state. No gold accuracy badge before verified evidence. |
| Requests | Same-origin /api/v1. Comma-joined identifiers, repeated sentiment parameters, cursor strings, idempotency headers and JSON error.request_id retained. Non-JSON success on a JSON call is an integration error. |
| Downloads | Navigate directly to the relative signed URL in the same browser, allowing the scoped HttpOnly cookie. The API enforces expiry and ownership. |
| Operations | Model gate requires 1,500 adjudicated comments. Readiness failure is HTTP 503. The health endpoint still reports a degraded status without a model. |

The original AI Studio notes are historical. In particular, dependency management is Bun only, pagination currently uses opaque decimal offsets, and operational acceptance follows the root test report.
