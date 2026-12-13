# Creator Insights API integration

Use [the generated operation inventory](../contracts/ENDPOINTS.md) for each path, parameter name, request type, success code and result. [OpenAPI](../contracts/openapi.json) defines constraints, security, enums and nullability. [Generated TypeScript](../contracts/api-types.ts) exports schema types and Operations indexed by method and path. Run `python -m backend.generate` from the root in the backend environment and check `git diff --exit-code -- contracts`. No source credentials or inference calls are required. Regenerate with default limits. The small generator covers the OpenAPI subset in this service. It maps multipart binary to Blob and does not generate a runtime client.

Use one same-origin base /api/v1. /metrics is outside the prefix. Public routes are health and auth. Require Authorization Bearer for workspace, admin and metrics, except same-origin signed file navigation. /admin requires an active admin. Deny other owners with 404. Every response has X-Request-ID and X-Data-Mode (production or demo). Unknown values are null. ISO datetimes use UTC. Cursor values are decimal offsets, treated as opaque. Reset when filters change, refresh after concurrent inserts. Default 50, maximum 100. total appears on include_total=true. Repeated sentiment parameters, comma-separated ids, video_ids, run_ids and run status. Send only populated parameters.

## Browser session

Register with POST /auth/register and JSON like `{"email":"viewer@example.org","password":"<user supplied>","display_name":"Viewer"}`. Login omits display_name. Both and refresh return {user, access_token}. Keep the 15-minute opaque token in memory. Send credentials include on auth requests. The 14-day HttpOnly refresh cookie uses SameSite=Lax and Path=/api/v1/auth. POST refresh and logout require browser Origin exactly matching ORIGIN and **X-CSRF: 1**. Rotate once, single-flight across requests, invalidate the whole family on reuse. Logout clears both cookies. The independent HttpOnly SameSite=Strict report_session cookie at /api/v1/reports binds navigated downloads to the active owner. Production uses Secure. No wildcard CORS. DELETE /me accepts `{"email":"viewer@example.org"}` and deletes immediately. Handle empty 204 responses. Login failure is generic. Auth requests allow five per minute per IP and email, writes 60/minute per user, predict 30/minute, imports 5/hour and reports 10/hour. Retry-After is a conservative window in seconds.

Example failure

```json
{"error":{"code":"MODEL_UNAVAILABLE","message":"Model unavailable","details":{},"request_id":"<request UUID>"}}
```

400/422 validation, 401 session, 403 role or policy, 404 hidden or absent, 409 conflict, 413 oversized, 429 throttled, 503 service or model missing, 504 inference timeout. The gate uses 409 MODEL_GATE_FAILED with details.override_allowed and gate_message. POST requests to /videos, /videos/{id}/runs, /imports/{id}/commit and /reports require Idempotency-Key. Use a fresh UUID per logical action. A user-scoped key replays the original submission within the 24h retention period. A different path or body conflicts. Poll the returned ID for current state. Optional keys on /predict/jobs replay the ID only. Temporary jobs become unavailable after one hour, even if the key is still retained.

## Appendix B extensions and screen mapping

| Extension | Transport decision |
| --- | --- |
| A-1 | My Videos DELETE archives, POST restore returns the video. Operator purge is separate. |
| A-2 | History supports status CSV or active, video_id, kind, from and to. Retry creates a new run after failure. Quota retry reuses its checkpoint. |
| A-3 | Comment Explorer accepts up to 20 comma-separated ids, all five sorts plus legacy aliases, outcome including error, repeated sentiment and optional feedback filters. Only top-level comments are collected. Language en denotes a passed English gate, otherwise null. |
| A-4 | Video filters all/completed/active/attention and added_desc/comments_desc/positive_desc/positive_asc. completed tests for an available completed snapshot. latest_run may be newer. Use latest_completed_run_id for comparisons. |
| A-5 | AuthUser includes onboarding_completed. PATCH /me edits profile, DELETE requires confirmation above. |
| A-6 | source is youtube or csv_dataset. CSV url and youtube_video_id are null. Private IDs are scoped per account. POST /videos with analyze=false returns outcome added and null run_id after format and policy checks. No verification of existence until validation or collection. |
| A-7 | Analytics returns points, coverage, per_video and series keyed by video. UTC day, Monday week, calendar month. Dashboard accepts 7d/30d/90d/all. Use all for undated datasets. |
| A-8 | Upload multipart file plus title for a new private dataset, or video_id of an owned CSV dataset. PATCH mapping e.g. {"text":"Comment","published_at":"Date"}. Explicit IDs dedupe, repeated text survives. Empty rows skipped. Over 50k combined rows require splitting before commit. Report filters accept Explorer fields but pagination is ignored. GET download returns {url,expires_at}. Follow immediately in the same browser. Links last up to five minutes, reports 24h. |
| A-9 | Model metadata and evaluation can be null. Use target_verified only. Admin activation returns {activated,model}. |
| A-10 | DEV_AUTO_USER requires development/test and APP_MODE=demo. No fake sentiment or analytics. |
| A-11 | Playground POST /predict {"text":"..."} or /predict/batch {"texts":["..."]}. 5000 characters each, 100 synchronous, 5000 asynchronous. /predict/jobs returns id, run-style status, total, scored, model_version, expiry, error_code and nested items page with index and text. |
| A-12 | POST topics asynchronously, poll GET through ready, insufficient_data or failed. R1–R4 are run recommendations. R5 is pair-specific on /compare recommendations. |

## Interpretation

Sentiment labels are lowercase. counts.unscorable includes errors, counts.errors is its diagnostic subset. unsupported_language is separate. The three shares divide by scored and are null when scored is zero. Progress counts physical rows. The run snapshots threshold and repeat policy at submission. Exact-text collapse, if enabled, counts the first row only per run for aggregates and topics. Explorer retains all rows. include_neutral controls CSV comment exports, summary denominators retain all scored labels. Timezone is a display preference. Cross-run dashboard uses current threshold for the low-confidence count. Date-filtered summaries omit undated comments. Trends never invent timestamps. Change requires adjacent windows, at least 30 scores each, one model and complete timestamps. Different sources within a window can still confound comparisons. Rankings omit actively processing videos. Comparison uses 2–4 distinct run IDs, including two runs of one resource. Do not infer causality.

## Frontend reconciliation

See [API integration report](API_INTEGRATION_REPORT.md) for applied frontend changes. Use the generated TypeScript projections. Cross-tab logout clears the in-memory cache. The client sends X-CSRF on refresh and logout, and account deletion includes the typed email. Browser integration uses one origin. Treat the original frontend notes as a historical export.
