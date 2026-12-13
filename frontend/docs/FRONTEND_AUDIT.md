# Frontend Audit — Baseline Inspection

**Date:** 2026-12-12  
**Scope:** Existing Creator Insights frontend prior to `/api/v1` contract migration and 18-module expansion.

---

## 1. File Tree & One-Line Purpose

| Path | Purpose |
| --- | --- |
| `.env` | Local preview environment setting (`VITE_USE_MOCK=true`, gitignored). |
| `.env.example` | Sample environment file (`VITE_USE_MOCK=false`). |
| `index.html` | HTML entry point with Google Fonts (`DM Sans`, `Space Grotesk`) and base styling. |
| `metadata.json` | AI Studio applet metadata. |
| `package.json` | Dependencies (`react`, `react-router-dom`, `@tanstack/react-query`, `recharts`, `lucide-react`, `motion`) and scripts (`dev`, `build`, `preview`, `clean`, `lint`). |
| `tsconfig.json` | TypeScript compiler configuration (`ES2022`, `vite/client` types, `noEmit`). |
| `vite.config.ts` | Vite config with Tailwind v4, React plugin, `base: './'`, and `/api -> http://127.0.0.1:8000` dev proxy. |
| `README.md` | Existing documentation covering mock mode and legacy `/api/*` endpoints. |
| `src/main.tsx` | React root mount (`createRoot`). |
| `src/App.tsx` | `QueryClientProvider`, `HashRouter`, and 5 routes (`/`, `/videos`, `/videos/:id`, `/add`, `/try`) inside `AppLayout`. |
| `src/index.css` | Tailwind v4 import, theme tokens (`--color-canvas`, `--color-sidebar`, `--color-ink`, `--color-muted`, `--color-line`, `--color-primary`, sentiment tokens), `.ci-card`, reduced-motion rule. |
| `src/api/types.ts` | Legacy API TypeScript types (`Sentiment`, `Video`, `DashboardResponse`, `VideoDetailResponse`, `PredictResponse`, `ApiError`). |
| `src/api/client.ts` | Legacy `/api/*` fetch client (`getHealth`, `getDashboard`, `getVideos`, `getVideoById`, `addVideos`, `predictComments`) and `USE_MOCK` flag. |
| `src/api/index.ts` | Re-exports `types.ts` and `client.ts`. |
| `src/api/mockData.ts` | In-memory mock store (`SEED_VIDEOS`), simulated processing timer, and keyword-based `scoreComment` heuristic. |
| `src/api/mockData.test.ts` | Node `node:test` unit tests for legacy mock endpoints. |
| `src/api/thumbnails.ts` | Offline SVG data-URI thumbnail generator for mock videos. |
| `src/components/AppLayout.tsx` | Desktop fixed sidebar, mobile header + bottom nav, `Demo data` badge, `getHealth` query. |
| `src/components/SentimentBar.tsx` | Stacked horizontal sentiment bar with percentage labels or `"In progress"` indicator. |
| `src/components/SentimentLabel.tsx` | Colored square swatch + accessible sentiment label text. |
| `src/components/StateBlocks.tsx` | Reusable `ErrorState`, `EmptyState`, and `SkeletonBlock` components. |
| `src/components/VideoThumbnail.tsx` | Lazy 16:9 image renderer with SVG/title fallback on error. |
| `src/constants/sentiment.ts` | Sentiment colors, WCAG AA text colors, `formatCount`, `formatPercent`, `formatPointChange`. |
| `src/constants/sentiment.test.ts` | Unit tests for `sentiment.ts` formatting helpers. |
| `src/utils/youtube.ts` | Client-side YouTube URL parsing (`extractYouTubeId`, `analyzeYouTubeUrlLines`). |
| `src/utils/youtube.test.ts` | Unit tests for `youtube.ts`. |
| `src/pages/OverviewPage.tsx` | KPI cards, donut distribution chart, 7-day trend line chart, and 3 recent videos. |
| `src/pages/VideosPage.tsx` | Search, status filter, sort, stacked bars, and 10s polling while any video is `Processing`. |
| `src/pages/VideoDetailPage.tsx` | Video summary, sentiment breakdown, topics, sample comments with sentiment tabs, 404 state. |
| `src/pages/AddVideosPage.tsx` | Multi-line YouTube URL textarea with client-side validation counts and submission. |
| `src/pages/TryModelPage.tsx` | Batch comment prediction (up to 100 lines), preset buttons, elapsed timer, confidence bars. |

---

## 2. Page-by-Page Inventory & States

| Page / Route | Data Read (Method / Type / Fields) | Components Used | States Implemented |
| --- | --- | --- | --- |
| `OverviewPage` (`/`) | `getDashboard()` -> `DashboardResponse` (`videos`, `video_count`, `comments`, `positive`, `positive_change`, `distribution`, `trend`) | `OverviewSkeleton`, `ErrorState`, `EmptyState`, `ResponsiveContainer`, `PieChart`, `LineChart`, `VideoThumbnail`, `SentimentBar` | Loading, Empty, Error (with Retry), Success. Missing: in-progress-only state, coverage line, small-sample dashed segments, dynamic date range. |
| `VideosPage` (`/videos`) | `getVideos()` -> `Video[]` (`id`, `title`, `thumbnail`, `status`, `comments`, `positive`, `neutral`, `negative`, `analyzed`, `url`) | `VideosSkeleton`, `ErrorState`, `EmptyState`, `VideoThumbnail`, `SentimentBar` | Loading, Empty (library & filtered), Error (with Retry), Success. Missing: cursor pagination, URL query state, Archive/Restore, Reanalyze modes, `source` badge. |
| `VideoDetailPage` (`/videos/:id`) | `getVideoById(id)` -> `VideoDetailResponse` (plus `topics`, `comments_sample`) | `VideoDetailSkeleton`, `ErrorState`, `VideoThumbnail`, `SentimentBar`, `SentimentLabel` | Loading, Error, 404 (`Video not found`), Success. Missing: run selector (`?run=`), `runs` history, granularity trend chart, evidence-backed topics & recommendations, `comments` explorer link, report button. |
| `AddVideosPage` (`/add`) | `addVideos(urls)` -> `AddVideosResponse` (`added`, `videos`) | `EmptyState`, `ErrorState`, `SkeletonBlock` | Loading (mutation), Empty, Error (with Retry), Success. Missing: server validation (`POST /videos/validate`), `Idempotency-Key`, live run progress polling, CSV Import tab, retry/cancel controls. |
| `TryModelPage` (`/try`) | `predictComments(comments)` -> `PredictResponse` (`results: { label, confidence }[]`) | `SentimentLabel`, `EmptyState`, `ErrorState`, `SkeletonBlock` | Loading (elapsed timer), Empty, Error (with Retry), Success. Missing: Single vs Batch tabs, 3-class probabilities, non-scored statuses (`unscorable_empty`, `unsupported_language`, `error`), `429` countdown, CSV formula neutralization. |

---

## 3. API Client & Error Handling

- **Base URL:** Calls relative `/api/...` URLs directly in `src/api/client.ts` (lines 68, 75, 82, 89, 97, 113). Vite proxies `/api` to `http://127.0.0.1:8000` (`vite.config.ts` lines 42–47). Not yet aligned to `/api/v1` or `VITE_API_BASE_URL`.
- **Legacy Endpoints Used:**
  - `getHealth()` -> `GET /api/health`
  - `getDashboard()` -> `GET /api/dashboard`
  - `getVideos()` -> `GET /api/videos`
  - `getVideoById(id)` -> `GET /api/videos/${encodeURIComponent(id)}`
  - `addVideos(urls)` -> `POST /api/videos`
  - `predictComments(comments)` -> `POST /api/predict`
- **Error Handling:** `requestJson` (`src/api/client.ts` lines 23–62) wraps `fetch`, parses JSON `detail` if present, and throws `ApiError(message, status, detail)`. It does **not** fall back to mock data on network/HTTP failure.
- **Auth / Headers:** No `Authorization` header, no `credentials: 'include'`, no `X-Request-ID` extraction, no `Idempotency-Key` support, and no `401` single-flight refresh.

---

## 4. Mock Mode & Demo Labeling

- **Selection:** `src/api/client.ts:21` defines `export const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';`. Each client function branches directly on `if (USE_MOCK)` and statically imports `src/api/mockData.ts` (lines 1–8), meaning mock code is bundled into production builds even when `VITE_USE_MOCK=false`.
- **Demo Badge:** `src/components/AppLayout.tsx:27` computes `isDemoMode = USE_MOCK || healthQuery.data?.mode === 'mock'` and renders a compact `"Demo data"` badge in the sidebar footer (lines 91–106) and mobile top header (lines 131–138). Does not yet display the master-required persistent banner `"Demo data — not real analysis results"` or enforce a build failure if mock mode is enabled for production.

---

## 5. Date Formatting, Status Parsing & Percentage Math

- **Pre-formatted display strings from data:** `src/api/mockData.ts` supplies human-formatted strings in `analyzed` (`"Today, 09:42 AM"`, `"Yesterday, 06:15 PM"`, `"Queued 2 min ago"`, `"3 days ago"`, etc. at lines 40, 95, 142, 164, 203, 250, 289, 335, 458). Displayed verbatim in `OverviewPage.tsx:478`, `VideosPage.tsx:335,417`, and `VideoDetailPage.tsx:161` rather than formatting ISO 8601 timestamps.
- **Status parsing:** Hardcoded binary `"Completed" | "Processing"` (`src/api/types.ts:3`), checked in `SentimentBar.tsx:20`, `OverviewPage.tsx:480`, `VideosPage.tsx:60,72-73,102-103,342,362`, and `VideoDetailPage.tsx:70,149,163,195,253,319,324`. Missing the 9 canonical `RunStatus` states.
- **Percentage math:**
  - `src/api/mockData.ts:392-395`: Computes weighted `positivePct`, `neutralPct`, `negativePct` (rounded independently, not largest-remainder).
  - `src/pages/OverviewPage.tsx:160`: `Math.round((value / distributionTotal) * 100)` — independent rounding can sum to 99% or 101%.
  - `src/components/SentimentBar.tsx:29-32`: Normalizes widths from pre-rounded integer percentages `positive`, `neutral`, `negative`.
  - `src/pages/TryModelPage.tsx:309`: Independent percentage rounding `(count / evaluated.length) * 100`.

---

## 6. Hard-Coded Data Locations

- `src/api/mockData.ts:22-311`: `SEED_VIDEOS` (7 videos, pre-rounded integer percentages, static topics, static comments_sample).
- `src/api/mockData.ts:402`: Hardcoded `positive_change: 4.2`.
- `src/api/mockData.ts:409-412`: Hardcoded 7-day trend labels `['Mon'...'Sun']` and baseline numbers `[64, 66, 65, 69, 72, 70, ...]` / `[23, 22, 24, 20, 19, 20, ...]` / `[13, 12, 11, 11, 9, 10, ...]`.
- `src/api/mockData.ts:479-579`: Keyword-matching heuristic `scoreComment` (`POSITIVE_WORDS`, `NEGATIVE_WORDS`) simulating live inference on arbitrary text.
- `src/pages/AddVideosPage.tsx:16-21`: `SAMPLE_URLS` preset links.
- `src/pages/TryModelPage.tsx:22-51`: `EXAMPLE_PRESETS` example comments.

---

## 7. Existing TypeScript Types

Located in `src/api/types.ts` (lines 1–93):
- `Sentiment = 'Positive' | 'Neutral' | 'Negative'` (PascalCase, legacy)
- `VideoStatus = 'Completed' | 'Processing'`
- `Video` (`id`, `title`, `thumbnail`, `status`, `comments`, `positive`, `neutral`, `negative`, `analyzed`, `topics`, `url?`)
- `HealthResponse` (`status: 'ok'`, `mode: string`)
- `DashboardResponse`, `SentimentDistribution`, `SentimentTrend`
- `CommentSample`, `VideoDetailResponse`, `AddVideosRequest`, `AddVideosResponse`, `PredictRequest`, `PredictionResult`, `PredictResponse`, `ApiError`.

---

## 8. Accessibility Observations

- **Good baseline:** `AppLayout` includes a skip-to-content link (`AppLayout.tsx:31-36`), semantic `<aside>`, `<nav>`, `<header>`, `<main>`, `aria-label`s, and `SentimentLabel` pairs swatches with WCAG AA text colors (`SENTIMENT_TEXT_COLORS`).
- **Gaps:**
  - `VideosPage.tsx:314-318`: Clickable `<tr onClick>` relies on a nested `<Link>` for keyboard navigation without `role` or row focus indicator.
  - Charts (`OverviewPage.tsx:264-430`) lack accessible text summaries and data table alternatives.
  - Route changes do not move focus to the page `<h1>` heading.
  - No modal/dialog focus-trap primitive exists yet, and no `axe-core` automated checks are configured.
  - Missing `role="region"` / error boundaries per route and offline banner.

---

## 9. Standing Rule Violations (Ranked by Severity)

1. **Critical — Legacy `/api/*` Contract & Static Mock Bundle:** `src/api/types.ts` and `src/api/client.ts` use legacy `/api/*` endpoints and PascalCase types instead of canonical `/api/v1` contracts, and statically import `mockData.ts` instead of isolating mock mode behind `VITE_DATA_MODE=mock` and excluding it from production builds.
2. **High — Missing 13 of 18 Required Product Modules:** Auth/registration, onboarding, CSV import, Comment Explorer + feedback, Analytics, Compare, History, Topics/Recommendations, Reports, Settings, Model info/provenance, Admin RBAC, and system 403/404/offline boundaries do not exist yet.
3. **High — Client-Side Keyword Prediction & Client-Authoritative URL Validation:** `mockData.ts` runs heuristic keyword scoring (`scoreComment`) on arbitrary user text in Try the Model, and `AddVideosPage.tsx` relies purely on client-side URL parsing instead of `POST /videos/validate`.
4. **Medium — Percentage Rounding & Missing Null Handling:** Percentages are pre-rounded integers (`positive: 74`) instead of authoritative counts + `0..1` fractions with largest-remainder rounding (`distributeRounded`), and `null` shares/deltas are not represented distinctly from `0`.
5. **Medium — Missing Demo Banner Text & Pre-Formatted Timestamps:** `AppLayout` shows `"Demo data"` instead of `"Demo data — not real analysis results"`, and timestamps rely on strings like `"Today, 09:42 AM"` rather than ISO 8601 timestamps formatted via `formatRelativeTime`.

---

## 10. Baseline Command Results (Captured 2026-12-12)

- `npm run lint` (`tsc --noEmit`): **Passed** (0 errors).
- `npm run build` (`vite build`): **Passed** (`dist/` built in 1.02s; 1 chunk warning >500kB).
- `npx --yes tsx --test src/utils/youtube.test.ts src/constants/sentiment.test.ts src/api/mockData.test.ts`: **Passed** (9/9 tests passed).
