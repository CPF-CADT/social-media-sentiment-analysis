# Creator Insights — Frontend Handoff for Backend Integration (Codex)

**Date:** 2026-12-12  
**Frontend Stack:** React 19, TypeScript 7, Vite 8, Tailwind CSS v4, React Router v7 (`HashRouter`), TanStack React Query v5, Recharts v3, Vitest + MSW v3 + axe-core

---

## 1. Architecture Summary

- **Routing (`src/App.tsx`):** `HashRouter` with code-split `React.lazy` pages wrapped in per-route `<RouteErrorBoundary>` + `<Suspense>`.
  - Public routes: `/login`, `/register`
  - Protected routes (wrapped in `RequireAuth` + `AppLayout` + `OnboardingModal`): `/`, `/add`, `/videos`, `/videos/:id`, `/videos/:id/comments`, `/analytics`, `/compare`, `/history`, `/reports`, `/try`, `/model`, `/settings`
  - Admin RBAC routes (wrapped in `RequireAdmin`): `/admin`, `/admin/*`
  - Fallback: `/overview` redirects to `/`; `*` renders `NotFoundPage` (`404`).
- **Transport Isolation (`src/api/`):**
  - `src/api/client.ts` delegates every operation through `getTransport()` (`src/api/mode.ts`).
  - `httpTransport` (`src/api/httpTransport.ts`) targets `VITE_API_BASE_URL` (default `/api/v1`) and **never** falls back to mock data.
  - `mockTransport` (`src/api/mockTransport.ts`) is only dynamically imported when `__ALLOW_MOCK__ && DATA_MODE === 'mock'`. Production `vite build` sets `__ALLOW_MOCK__ = false`, excludes `mockTransport` from `dist/`, and explicitly throws if `VITE_DATA_MODE=mock`.
- **Display & Formatting Isolation (`src/api/format.ts`, `src/api/adapters.ts`):**
  - Largest-remainder percentage rounding (`distributeRounded`) so 3-class displayed shares always sum cleanly to `100%` when `scored > 0`.
  - Distinct handling for `null` vs `0` shares/deltas (`formatPercent`, `formatDeltaPoints`), ISO-8601 relative/absolute formatting (`formatRelativeTime`, `formatDateTime`, `formatLocalDateTimeWithZone`), and CSV formula-injection neutralization (`neutralizeCsvCell`, `buildPlaygroundCsv`).

---

## 2. Production Build & Security Hygiene Verification

Verified on 2026-12-12:
- **API-mode production build (`VITE_DATA_MODE=api npm run build`):** Succeeded cleanly into `dist/`.
  - `dist/assets/*.js` contains zero occurrences of `mockTransport`, `SEED_VIDEOS`, `VITE_USE_MOCK`, or secret/API-key patterns (`AIzaSy...`, `sk-...`).
  - Zero `.map` source map files exist in `dist/`.
- **Production safety gate (`VITE_DATA_MODE=mock npm run build`):** Exited with status `1` and error `Production build refused: VITE_DATA_MODE=mock is forbidden in production builds.`
- **Auth & XSS hygiene:**
  - Zero `dangerouslySetInnerHTML`, `eval`, or inline scripts in `src/`.
  - Tokens never touch `localStorage`, `sessionStorage`, JS cookies, URLs, or `console.log`.
  - Hostile comment strings (e.g. `<script>alert("xss")</script>`) render strictly as text nodes.
  - External YouTube links (`buildYouTubeVideoUrl`) construct `https://www.youtube.com/watch?v=<validated-id>` and use `rel="noopener noreferrer"`.
- **Dependency Audit Status (`npm audit`):**
  - This repository locks dependencies with `bun.lock` rather than `package-lock.json`.
  - Running `npm audit --json` returned `ENOLOCK` (requires `package-lock.json`), and `bun pm scan` requires configuring a third-party scanner in `bunfig.toml`.
  - **Recommendation for CI:** Generate a transient lockfile in CI (`npm i --package-lock-only --ignore-scripts && npm audit --audit-level=high`) or enable a Bun security scanner before tagging production releases.

---

## 3. Backend Integration Checklist for Codex

1. **Mount canonical routes under `/api/v1`** matching `docs/API_CONTRACT_NOTES.md`.
2. **Cookies & CORS:** Set `httpOnly`, `SameSite=Lax` (or `None; Secure` if cross-origin) refresh cookies on `POST /auth/register`, `POST /auth/login`, and `POST /auth/refresh`, and clear them on `POST /auth/logout` and `DELETE /me`.
3. **Response Headers:** Return `X-Request-ID` on every response (matching `error.request_id`), `Retry-After` on `429`/`503`, and `X-Data-Mode: demo` if the backend runs in demo/stub mode.
4. **Idempotency:** Honor `Idempotency-Key` headers on `POST /videos`, `POST /videos/{id}/runs`, `POST /imports/{id}/commit`, `POST /reports`, and `POST /predict/jobs`.
5. **Model Target Verification:** Keep `target_verified: false` on `GET /model` until evaluated against a representative human-labeled test set (`n >= 1000`). The frontend strictly suppresses any `85%` accuracy claim whenever `target_verified === false`.
6. **Report Downloads:** `GET /reports/{id}/download` returns `{ url, expires_at }`. Ensure signed URLs set `Content-Disposition: attachment` and neutralizes CSV cells (`=`, `+`, `-`, `@`, tab, CR) on generated exports.
7. **Regenerate OpenAPI Types:** Export `contracts/api-types.ts` from FastAPI OpenAPI and map into `src/api/types.ts`, `src/api/auth-types.ts`, and `src/api/settings-types.ts`.

---

## 4. Test & Verification Inventory

- `npm run lint` (`tsc --noEmit`): 0 TypeScript errors across `src/`.
- `npm test` (`vitest run`): 8 test suites, 34 tests passing (unit math/format/YouTube helpers, adapters, MSW v3 HTTP transport single-flight refresh & headers, component/page behavior + `axe-core` accessibility checks on all major flows).
- `e2e/creator-insights.spec.ts`: Full-stack CI Playwright suite with `@axe-core/playwright` (ready for execution against the Docker Compose stack).
