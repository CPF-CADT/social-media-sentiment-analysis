# Creator Insights

Audience sentiment analytics frontend for YouTube creators showing 3-class comment sentiment (`Positive`, `Neutral`, `Negative`), evidence-backed topic clustering, historical run tracking, multi-video comparison, CSV imports, report exports, model provenance, and role-based administration.

Built to pair with a Python FastAPI + PostgreSQL + Redis/RQ + ML backend via canonical `/api/v1` contracts.

---

## Tech Stack

- **React 19 + TypeScript + Vite 8**
- **Tailwind CSS v4** (`@tailwindcss/vite`, design tokens in `src/index.css`)
- **React Router v7** (`HashRouter`, route-level lazy loading)
- **TanStack React Query v5** (visibility-aware polling, caching, cancellation)
- **Recharts** (donut, stacked/trend charts paired with accessible data table alternatives)
- **Vitest + React Testing Library + MSW v3 + axe-core** (unit, integration, and accessibility tests)
- **Playwright + @axe-core/playwright** (CI full-stack E2E specs in `e2e/`)

---

## Development

Use Bun 1.4.5, the checked-in bun.lock and Node 22.22. From this directory:

```sh
bun install --frozen-lockfile
bun run dev:demo
```

Choose Demo User or Demo Administrator. This is explicit fixture mode. For real access start the stack from the parent directory with `docker compose up --build` and open http://localhost:8080. To work with Vite directly run `bun run dev` with VITE_DATA_MODE=api and VITE_API_BASE_URL=/api/v1. Vite forwards /api to 127.0.0.1:8000. Set backend ORIGIN to the exact Vite browser origin before starting the API. Mock production builds are rejected.

## Contract and tests

From the repository root run `python -m backend.generate` using backend dependencies. This updates both contracts/ and src/api/generated.ts. See [integration report](../docs/API_INTEGRATION_REPORT.md). From frontend/ use:

```sh
bun run lint
bun run test --pool=threads --maxWorkers=1
bun run build
bun audit --audit-level=high
bun x playwright install chromium
```

Set PLAYWRIGHT_BASE_URL to the test origin. Run `bun x playwright test e2e/demo.spec.ts` against explicit mock mode, `bun x playwright test e2e/session.spec.ts` against a clean API deployment without an active model, and the creator-insights suite only against the disposable fixture backend described in the root test report. Windows uses installed Chrome.

## Application Routes

- `/login`, `/register` — Account sign-in, registration (10+ char password), `httpOnly` cookie session refresh
- `/` — Overview dashboard (`7d`, `30d`, `90d`, `all`), KPI summary, distribution donut + accessible table, sentiment trend + coverage, recent videos
- `/add` — YouTube URL server validation (`POST /videos/validate`) & 4-step CSV comment dataset import wizard
- `/videos` — Library search, status tabs, sort, cursor pagination, Archive/Restore, Reanalyze modes
- `/videos/:id` — Historical run selector (`?run=`), sentiment breakdown, trend granularity, evidence-backed topics, actionable recommendations
- `/videos/:id/comments` — Comment Explorer with multi-filters, prediction feedback submit/withdraw, safe literal text rendering
- `/analytics` — Cross-video sentiment trends (`day`/`week`/`month`) + table toggle
- `/compare` — Side-by-side comparison for 2–4 completed runs with small-sample (`<30`) and model-version caveats
- `/history` — Run lifecycle list, expandable event timelines, `"Model changed"` badges, retry & cancel
- `/reports` — CSV and PDF export jobs, row-limit truncation notices, signed download links, regenerate/retry
- `/try` — Single (English + non-scored outcomes) and Batch (<=100 sync or async job) model playground with CSV formula-neutralized export
- `/model` — Model provenance, strict `target_verified`-gated `85%` claim, evaluation metrics, confusion matrix table, service readiness
- `/settings` — Preferences (with calibration note & unsaved-changes guard), display name, account deletion confirmation
- `/admin` — Admin-only RBAC console (`Overview`, `Runs`, `Users`, `Feedback` without export, `Models` with gate + override audit flow)
- `*` — Accessible 404 Not Found page + per-route error boundaries + offline banner
