# Creator Insights — Requirement Acceptance Matrix

**Date:** 2026-12-12  
**Status Legend (Mandatory Categories):**
- `Implemented and tested in demo mode` — Implemented in UI + typed client + mock transport, and covered by passing automated Vitest/MSW/component tests (plus live Chromium preview checks where noted).
- `Implemented but not tested` — Implemented in code, not yet executed against a live runtime.
- `Blocked by the real backend` — Frontend UI and `/api/v1` HTTP client are implemented, but true end-to-end execution requires Codex's FastAPI + PostgreSQL + Redis/Worker + ML runtime.
- `Not implemented` — Missing in codebase.

---

## 18 Mandatory Requirement Groups

| # | Requirement Group | Primary Routes / Files | Frontend Demo Status | Real Backend Integration Status | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | **Authentication and registration** | `/login`, `/register`, `authStore.ts`, `httpTransport.ts`, `AuthGuard.tsx` | Implemented and tested in demo mode | Blocked by the real backend | Generic `401`, `409` duplicate email, `429` `Retry-After` countdown, `10+` char password rule, memory-only token, MSW single-flight refresh tested. Real `httpOnly` cookie roundtrip awaits FastAPI. |
| 2 | **User onboarding** | `OnboardingModal.tsx`, `AppLayout.tsx` | Implemented and tested in demo mode | Blocked by the real backend | Skippable onboarding explaining English-only scope and sentiment classes; persists `onboarding_completed=true` via `PATCH /me`. |
| 3 | **Complete overview dashboard** | `/`, `OverviewPage.tsx`, `ChartTableToggle.tsx` | Implemented and tested in demo mode | Blocked by the real backend | `7d`/`30d`/`90d`/`all` presets, 4 KPIs, donut + data table toggle, trend chart + coverage line + `<20` small-sample note, empty & in-progress-only & error states tested. |
| 4 | **YouTube video validation and submission** | `/add`, `AddVideosPage.tsx` | Implemented and tested in demo mode | Blocked by the real backend | Debounced `POST /videos/validate`, per-link status badges (`valid`, `invalid_format`, `duplicate_in_request`, `already_added`, `unavailable`, `comments_disabled`), `Idempotency-Key`, live run progress polling. |
| 5 | **CSV import with mapping and validation** | `/add`, `AddVideosPage.tsx` | Implemented and tested in demo mode | Blocked by the real backend | Sample template CSV download, 10 MB / `.csv` check, 4-step wizard (`Upload` -> `Map columns` -> `Review validation summary` -> `Queue run`), `Idempotency-Key` commit. |
| 6 | **Video management** | `/videos`, `VideosPage.tsx`, `ReanalyzeMenu.tsx` | Implemented and tested in demo mode | Blocked by the real backend | Search, status tabs (`All`, `Completed`, `In progress`, `Needs attention`, `Archived`), sort, cursor pagination, Archive/Restore, 3-mode Reanalyze with confirmation. |
| 7 | **Video Detail with historical run selection** | `/videos/:id`, `VideoDetailPage.tsx` | Implemented and tested in demo mode | Blocked by the real backend | `?run=` run selector preserving immutable historical snapshots, trend granularity (`day`/`week`/`month`), non-scored breakdown, report creation trigger. |
| 8 | **Comment Explorer with prediction feedback** | `/videos/:id/comments`, `CommentExplorerPage.tsx` | Implemented and tested in demo mode | Blocked by the real backend | Multi-filters (sentiment, confidence, search, date range, min likes, replies, language, feedback, outcome), safe literal XSS text rendering, submit & withdraw feedback. |
| 9 | **Advanced audience analytics** | `/analytics`, `AnalyticsPage.tsx` | Implemented and tested in demo mode | Blocked by the real backend | Cross-video date range, granularity (`day`/`week`/`month`), per-video comparison filter, accessible table toggle. |
| 10 | **Video comparison** | `/compare`, `ComparePage.tsx` | Implemented and tested in demo mode | Blocked by the real backend | 2–4 completed runs (`?runs=`), model-version caveat banner, `<30` scored comment suppression of positive point diff, overlaid trend chart + topics. |
| 11 | **Single and batch prediction playground** | `/try`, `TryModelPage.tsx` | Implemented and tested in demo mode | Blocked by the real backend | Single (5,000-char soft limit) & Batch (<=100 sync blocked at 101 + async job option), non-scored outcomes (`unscorable_empty`, `unsupported_language`, `error`), `429`/`503`, CSV formula-neutralized export, `"Not saved"` footer. |
| 12 | **Analysis history, progress, retry and cancellation** | `/history`, `HistoryPage.tsx`, `StatusPill` | Implemented and tested in demo mode | Blocked by the real backend | Status/kind/date filters, 9 `RunStatus` pills, expandable event timelines, `"Model changed"` indicator, Retry / Cancel controls, Copy error details. |
| 13 | **CSV and PDF report interfaces** | `/reports`, `ReportsPage.tsx`, `ReportDialog.tsx` | Implemented and tested in demo mode | Blocked by the real backend | Create CSV/PDF summary or comparison reports (`Idempotency-Key`), 3s visibility-aware polling while queued/generating, truncation notice, signed URL download, Regenerate/Retry. |
| 14 | **Topics and evidence-based recommendations** | `/videos/:id`, `VideoDetailPage.tsx` | Implemented and tested in demo mode | Blocked by the real backend | On-demand topic generation, topic cards with evidence comment dialog (`?ids=`), actionable `R1`–`R5` recommendation cards deep-linking to Comment Explorer filters. |
| 15 | **User profile and settings** | `/settings`, `SettingsPage.tsx` | Implemented and tested in demo mode | Blocked by the real backend | Explicit Save with dirty-state `beforeunload` warning, `calibration_note`, `exclude_repeated_text` explanation, display name update, email-confirmed account deletion (`DELETE /me`). |
| 16 | **Model information and system health** | `/model`, `ModelHealthPage.tsx` | Implemented and tested in demo mode | Blocked by the real backend | Strictly gates `85%` accuracy claim behind `target_verified === true` (zero `85%` shown when unverified), confusion matrix `<table>`, `evaluation === null` fallback, `/health/ready` checks. |
| 17 | **Administration and role-based access** | `/admin`, `AdminPage.tsx`, `RequireAdmin` | Implemented and tested in demo mode | Blocked by the real backend | Non-admin `403`, 5 admin tabs (`Overview`, `Runs`, `Users`, `Feedback`, `Models`), local-timezone quota reset, self-disable blocked, **zero copy/export on Feedback**, model gate + 20+ char override reason + 2nd confirm. |
| 18 | **Loading, empty, error, offline, forbidden and not-found states** | `StateBlocks.tsx`, `SystemPages.tsx`, `AppLayout.tsx` | Implemented and tested in demo mode | Implemented and tested in demo mode (offline/403/404) | Per-route `RouteErrorBoundary`, `404` `NotFoundPage`, `403` `ForbiddenState`, `OfflineBanner`, skeletons, empty states, explicit error + Retry with zero silent mock fallback. |

---

## Verification & Tooling Ledger

| Check | Outcome | Notes |
| --- | --- | --- |
| `npm run lint` (`tsc --noEmit`) | Passed | 0 TypeScript errors across `src/`. |
| `npm test` (`vitest run`) | Passed | 8 test files, 34 tests passing (including `axe-core` critical/serious checks in jsdom). |
| `VITE_DATA_MODE=api npm run build` | Passed | Zero mock transport code, zero `.map` files, zero secrets in `dist/assets/`. |
| `VITE_DATA_MODE=mock npm run build` | Passed (Refused as required) | Exited 1 with `Production build refused: VITE_DATA_MODE=mock is forbidden in production builds.` |
| `e2e/creator-insights.spec.ts` | Authored; execution blocked in standalone frontend env | Requires Playwright browsers + running Docker Compose backend stack (`@playwright/test` & `@axe-core/playwright` installed in CI). |
| `npm audit` | Returned `ENOLOCK` locally | Repo uses `bun.lock`; run `npm i --package-lock-only && npm audit` in CI before release. |
