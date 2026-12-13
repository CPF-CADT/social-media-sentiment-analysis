# API Contract Notes — `/api/v1` Frontend Integration

**Date:** 2026-12-12  
**Frontend Contract Modules:** `src/api/types.ts`, `src/api/auth-types.ts`, `src/api/settings-types.ts`, `src/api/transport.ts`, `src/api/httpTransport.ts`, `src/api/adapters.ts`, `src/api/format.ts`

---

## 1. Base URL & Transport Switching

- All endpoints use `VITE_API_BASE_URL` (default `/api/v1`).
- `normalizeApiBaseUrl()` (`src/api/mode.ts`) strips trailing slashes, upgrades bare `/api` to `/api/v1`, and prevents duplicate `/api/v1/api/v1` segments.
- Transport mode is controlled explicitly via `VITE_DATA_MODE`:
  - `api` (default, and mandatory in production builds): uses `httpTransport` (`src/api/httpTransport.ts`), never imports `mockTransport`.
  - `mock` (dev / preview only): lazily imports `src/api/mockTransport.ts`. Production builds (`vite build`) throw an explicit error if `VITE_DATA_MODE=mock`.
- **No silent fallback:** In `api` mode, HTTP errors (`4xx`/`5xx`) and network failures always throw `ApiRequestError` and render explicit retry/error states.

---

## 2. Authentication, Refresh & Security Headers

- Access token lives **only in memory** (`src/api/authStore.ts`), never `localStorage`, `sessionStorage`, JS-readable cookies, or URLs.
- Auth requests (`POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`) send `credentials: 'include'` so the backend can set/clear the `httpOnly` refresh cookie.
- **Single-flight `401` refresh:** Concurrent `401` responses share one in-flight `POST /auth/refresh` call (`singleFlightRefresh` in `httpTransport.ts`), retry the failed requests once on success, or clear memory auth state and redirect to `#/login?next=...` on failure.
- **Cross-tab logout sync:** Uses `BroadcastChannel('creator-insights-auth')` only (`LOGOUT` event). No token values are broadcast.
- **Server demo detection:** Any response carrying header `X-Data-Mode: demo` sets `serverDemoMode = true`, surfacing `"Demo data — not real analysis results"` in `AppLayout`.
- **Correlation & rate limits:** Extracts `X-Request-ID` (plus `error.request_id`) and parses `Retry-After` (integer seconds or HTTP-date) onto `ApiRequestError.retryAfterSeconds`.
- **Idempotency:** `POST /videos`, `POST /videos/{id}/runs`, `POST /imports/{id}/commit`, `POST /reports`, and `POST /predict/jobs` accept `Idempotency-Key` via `RequestOptions.idempotencyKey`.

---

## 3. Canonical Endpoint Map (`/api/v1`)

| Group | Method & Path | Client Method | Notes |
| --- | --- | --- | --- |
| **System & Model** | `GET /health` | `getHealth` | Returns `status`, `mode` (`production` \| `demo`), `model_loaded`, `model_version` |
| | `GET /health/ready` | `getReadiness` | Checks `database`, `redis`, `inference` |
| | `GET /model` | `getModel` | `target_verified` strictly gates any `85%` claim; `evaluation` may be `null` |
| **Auth & User** | `POST /auth/register` | `register` | Sets `access_token` in memory; handles `409 CONFLICT` |
| | `POST /auth/login` | `login` | Generic `401` message, `429` countdown via `Retry-After` |
| | `POST /auth/refresh` | `refresh` | Uses `httpOnly` refresh cookie (`credentials: 'include'`) |
| | `POST /auth/logout` | `logout` | Clears cookie server-side and broadcasts logout across tabs |
| | `GET /me`, `PATCH /me`, `DELETE /me` | `getMe`, `updateMe`, `deleteMe` | Profile, `onboarding_completed`, self-deletion |
| | `GET /me/settings`, `PATCH /me/settings` | `getSettings`, `updateSettings` | Explicit Save; `confidence_threshold`, `exclude_repeated_text`, `timezone`, etc. |
| **Dashboard & Analytics** | `GET /dashboard?range=` | `getDashboard` | `7d \| 30d \| 90d \| all` |
| | `GET /analytics/trend` | `getAnalyticsTrend` | `from`, `to`, `granularity`, optional `video_ids` (comma-joined) |
| | `GET /compare?run_ids=` | `compareRuns` | 2–4 completed runs + server `caveats` |
| **Videos & Validation** | `POST /videos/validate` | `validateVideos` | Server URL validation + metadata preview (debounced ~450ms in UI) |
| | `POST /videos` | `addVideos` | Submit URLs (`analyze: boolean`) with `Idempotency-Key` |
| | `GET /videos` | `getVideos` | Keyset cursor pagination, `q`, `status`, `sort`, `archived`, `include_total` |
| | `GET /videos/{id}` | `getVideoById` | Includes `runs[]` history & latest `summary` |
| | `POST /videos/{id}/archive`, `POST /videos/{id}/restore` | `archiveVideo`, `restoreVideo` | Soft archive & restore |
| | `POST /videos/{id}/runs` | `createVideoRun` | Modes: `incremental \| full \| rescore_with_active_model` + `Idempotency-Key` |
| **CSV Imports** | `POST /imports` | `createImport` | `multipart/form-data` (`file`, optional `video_id` or `title`) |
| | `PATCH /imports/{id}/mapping` | `updateImportMapping` | Returns `valid_rows`, `invalid_rows`, `duplicate_rows`, `errors`, `warnings` |
| | `POST /imports/{id}/commit` | `commitImport` | Queues run (`Idempotency-Key`) |
| **Runs, Topics & Recommendations** | `GET /runs`, `GET /runs/{id}` | `getRuns`, `getRunById` | Filter by `status`, `video_id`, `kind`, `from`, `to`, keyset `cursor` |
| | `GET /runs/{id}/events` | `getRunEvents` | Timestamped stage/warning/error timeline events |
| | `POST /runs/{id}/cancel`, `POST /runs/{id}/retry` | `cancelRun`, `retryRun` | Lifecycle control |
| | `GET /runs/{id}/summary` | `getRunSummary` | Immutable snapshot for a specific historical run |
| | `GET /runs/{id}/trend?granularity=` | `getRunTrend` | `day \| week \| month`, coverage (`with_timestamp / total`) |
| | `GET /runs/{id}/topics`, `POST /runs/{id}/topics` | `getRunTopics`, `generateRunTopics` | On-demand topic generation + evidence IDs |
| | `GET /runs/{id}/recommendations` | `getRunRecommendations` | Rules `R1`–`R5` with action payloads (`cta.to` or filter route) |
| **Comments & Feedback** | `GET /videos/{id}/comments` | `getVideoComments` | Supports `run_id`, `sentiment[]`, `min_confidence`, `max_confidence`, `q`, `published_from`, `published_to`, `min_likes`, `is_reply`, `language`, `has_feedback`, `status`, `sort`, `ids` (comma-joined), `cursor`, `include_total` |
| | `POST /predictions/{id}/feedback`, `DELETE /predictions/{id}/feedback` | `submitFeedback`, `withdrawFeedback` | `suggested_label` + optional `note` |
| **Playground** | `POST /predict` | `predictSingle` | `{ text }` -> single `PredictionResult` + `model_version` |
| | `POST /predict/batch` | `predictBatch` | `{ texts }` (up to 100) -> `items[]` + `model_version` |
| | `POST /predict/jobs`, `GET /predict/jobs/{id}` | `createPredictJob`, `getPredictJob` | Async playground job + polling |
| **Reports** | `POST /reports`, `GET /reports`, `GET /reports/{id}`, `GET /reports/{id}/download` | `createReport`, `getReports`, `getReportById`, `getReportDownload` | Signed download URL (`{ url, expires_at }`) clicked directly via anchor |
| **Admin (RBAC)** | `GET /admin/overview` | `getAdminOverview` | Queue depth, 24h failures, YouTube quota (`resets_at` Midnight PT ISO), latency, readiness |
| | `GET /admin/runs`, `POST /admin/runs/{id}/requeue` | `getAdminRuns`, `requeueAdminRun` | System-wide run ops |
| | `GET /admin/users`, `PATCH /admin/users/{id}` | `getAdminUsers`, `updateAdminUser` | Search users, toggle `status` or `role` |
| | `GET /admin/feedback`, `PATCH /admin/feedback/{id}` | `getAdminFeedback`, `reviewAdminFeedback` | Review queue (`accepted` / `rejected`). Frontend intentionally omits copy/export. |
| | `GET /admin/models`, `POST /admin/models/{id}/activate` | `getAdminModels`, `activateAdminModel` | Promotion gate enforcement (`409` or `activated: false`); optional `{ override_reason }` only when `override_allowed: true` |

---

## 4. Provisional Extensions & Backend Alignment Checklist for Codex

All TypeScript types in `src/api/types.ts`, `src/api/auth-types.ts`, and `src/api/settings-types.ts` are **provisional** until Codex generates `contracts/api-types.ts` from FastAPI OpenAPI. Specific assumptions Codex should confirm or align:

1. **Recommendation CTA routing (`Recommendation.cta`):** Frontend resolves `cta.to` (either direct route string or `{ path, params }`) and maps `R1`–`R5` deep links into Comment Explorer query filters (`sentiment`, `max_confidence`, `published_from`, etc.).
2. **Error Envelope:** Expects `{ error: { code, message, details?, request_id } }`; `httpTransport.ts` also reads FastAPI's legacy `{ detail: "..." }` string fallback for non-standard errors.
3. **Playground `illustrative_demo` flag:** `PredictSingleResponse` and `PredictBatchResponse` include optional `illustrative_demo?: boolean`. Mock transport sets `illustrative_demo: true`; real backend sets `false` or omits it.
4. **Settings `calibration_note`:** Optional `calibration_note?: string | null` on `GET /me/settings` lets the backend communicate threshold calibration guidance; UI displays a clear uncalibrated provisional notice if omitted.
5. **Model Activation Gate (`POST /admin/models/{id}/activate`):** Frontend supports both `{ activated: false, override_allowed, gate_message }` (200) and HTTP `409` (`MODEL_GATE_FAILED`) with `details.override_allowed` / `details.gate_message`.
6. **YouTube Quota Reset (`AdminOverview.youtube_quota.resets_at`):** Backend supplies ISO-8601 UTC timestamp for Midnight Pacific (`America/Los_Angeles`); frontend formats it into the viewer's local timezone via `Intl.DateTimeFormat`.
7. **Keyset Pagination Response:** All paginated endpoints use `{ items, next_cursor, total? }` where `total` is optional (`total` vs omitting `total` when `include_total` is false).
8. **Query Array Serialization:** `ids`, `run_ids`, and `video_ids` serialize as comma-separated query parameters (`?run_ids=a,b`), while repeated filters like `sentiment` serialize as repeated params (`?sentiment=positive&sentiment=neutral`). Verify FastAPI query parameter parsing matches this convention.
9. **Refreshing Types After Backend Generation:** Place Codex-generated OpenAPI types in `src/api/contracts/api-types.ts` and replace/re-export provisional interfaces cleanly without changing UI adapter contracts in `src/api/adapters.ts`.
