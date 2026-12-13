# Creator Insights — Codex Master Backend Implementation Assignment

## 1. Role, objective and authority
Act as Senior Backend Engineer, Solution Architect, ML Serving Engineer, DevOps Engineer and QA Lead. Work in the existing CPF-CADT/social-media-sentiment-analysis repository. Implement actual code, migrations, tests and documentation, not just a plan. The product is an English-first YouTube audience sentiment intelligence application with CSV dataset analysis. The frontend is concurrently being extended in Google AI Studio and will be exported later. Build the backend now, independently of that export. Do not redesign or replace the frontend, remove the legacy prototype before integration, or implement another frontend. Use a modular FastAPI API, PostgreSQL 16, SQLAlchemy 2, Alembic, Redis/RQ, a resident private Python inference service, and Docker Compose. Use existing repository dependencies and compatible pinned versions after inspection; document changes. Preserve the ML research, annotation provenance, datasets, experiment branches and notebooks. No LLM/Gemini inference and no fine-tuning pretrained models. The business target of 85% accuracy is NOT verified.

## 2. Source precedence and working rules
This document includes the technical lead's Part A blueprint verbatim as Appendix A and the full AI Studio frontend master specification as Appendix B. Appendix B is reference for UI behavior, endpoint shapes and acceptance criteria, NOT a directive to implement UI or operate AI Studio. For public API contract differences, Appendix B section 7, C.1 and the detailed endpoint-specific shapes in section 8 take precedence over Appendix A's older provisional contract; use this assignment's safeguards and ownership rules for all work. For unspecified fields, record explicit assumptions in docs/API_CONTRACT_NOTES.md, expose typed schemas, add tests, and avoid unnecessary endpoint changes. Do not mistake provisional types for generated types. Preserve the existing app until replacement is integrated. Reconcile actual repo HEAD, branches and file contents: historical statements in Appendix A may be stale or internally inconsistent. Never blindly cherry-pick, delete, reset, force-push, merge branches, alter training data or overwrite unrelated/uncommitted user work. Inspect git status, branch, recent history, inventory and runtime first; use a dedicated feature branch/worktree (e.g. feature/creator-insights-backend) if safe; if conflicting changes exist use a separate worktree or document the blocker. Keep changes local unless explicitly asked to push. Do not create cloud infrastructure, use paid services, request keys in chat, expose tokens, or deploy externally without authorization. Read AGENTS.md and existing repo instructions. Perform phases in dependency order and verify each. Do not wait for frontend export. Leave a clean runnable increment if environment limits stop work; document exact gaps. 

## 3. Product decisions and safe defaults
- Build for multi-user accounts and admin role. Auth and ownership checks are foundation, not a late afterthought. Authenticated user-owned resources only; server-side role checks; 404 for non-owned resources. Development test auto-user only behind explicit non-production configuration. No implicit demo fallback.
- Adopt proposed limits: 25 URLs per batch, 50,000 comments per run, CSV 10 MB / 100,000 rows, 5,000 characters per text, 100 sync texts, 5,000 async texts. Enforce server-side; configurable. Store no commenter author names by default. Distinguish duplicate source IDs from repeated text. Preserve independent CSV rows even if texts repeat; use import/file fingerprint and stable row identity for idempotency. CSV datasets are private per user; never leak or merge across users or allow unverified attachment to shared YouTube data. Canonical YouTube identity may be shared only with authorized access and compliance approval; no shared private CSV datasets, predictions or reports.
- English-only scope; mark unsupported and unscorable statuses, never assign Neutral to empty or unsupported text. Script detection alone cannot establish English; document Romanized Khmer and mixed-language limitations. No fabricated model predictions, confidence scores, metrics, trends, topics or reports. No model file -> explicit MODEL_UNAVAILABLE and readiness false. Training and gold-set evaluation are separate tasks; do not invent weights or claim benchmark completion. Existing candidate artifact, if present, must be verified by manifest, SHA-256 and pinned dependencies before load. No arbitrary pickle uploads. Tests may inject deterministic fake inference explicitly labeled as a test double; never ship fake inference as real. Verified accuracy requires human-adjudicated held-out data from unseen videos, documented provenance and >=85% accuracy. Secondary per-class recall 0.60 is proposed, not a confirmed release policy; make it configurable and document pending approval. Model override (if enabled explicitly) requires admin reason, audit, and remains unverified.
- YouTube data processing, owner authorization, derived metrics and retention are unresolved compliance decisions. Implement the client abstraction, strict validation, authorized collection flow, quota and retention mechanisms, but default live collection OFF and fail closed unless an approved policy/config is explicitly supplied. Use fake recorded responses for integration tests. CSV path can function independently with authorized user data. Do not claim permission or scrape. Do not implement public-video unrestricted aggregation as an assumed approved policy. Keep retention settings configurable, enforce source-specific policy, deletion requests, upstream deletions and account deletion; historical immutability is subject to lawful retention/deletion. Keep legal review, API audit, OAuth/channel ownership decision, CC BY-SA review, verified gold set, email provider/reset/verification, hardware/hosting as explicit public-release blockers if unresolved. No external calls in default CI. 
- Reports must use authorized data and approved policy only, neutralize CSV formula injection, label demo reports, store securely with expiry, return short-lived signed URLs via the canonical contract. Never expose cross-user report files. Use ReportLab for PDFs.
- Use single-origin deployment design (/api/v1) with same-site cookies, no permissive credentialed CORS, access token in memory on frontend, refresh rotation/reuse detection, CSRF/Origin validation, Argon2id, rate limits, secrets outside repo. API auth response and cookie details must be documented for frontend. No frontend secret or user credentials in logs. Admin bootstrap via secure local CLI/environment (no hardcoded default password in production). Protect metrics/internal inference endpoints. No automatic test-user login in production.
- Include actual error/request-ID envelope, X-Data-Mode, idempotency, UTC ISO timestamps, null unknowns, cursors, lowercase sentiment enum, immutable runs with versioned predictions and correct denominators. Explicitly specify whether counts of inference errors are included in unscorable or separate, and expose coverage, warnings and scored denominator; do not silently drop rows. Cross-video aggregates use only latest authorized completed run per resource and avoid double counting; no trend data for missing timestamps; nullable deltas when periods cannot be compared. For incremental runs make membership explicit: latest summary represents full intended analysis corpus (new and previously scored eligible comments, with pinned model version), not just new comments; never reuse incompatible model-version predictions. Older run snapshots remain intact subject to deletion/retention. Atomic promotion of latest completed run only on valid completion, including clearly labeled completed_with_warnings. No fake percent if total unknown. 

## 4. Execution milestones (all backend, proceed without frontend)

### M0 — Discovery and contract freeze
Audit current code, branch state, model assets, training/serving dependencies, source dataset provenance, existing tests and legacy mock API. Record baseline commands/outcomes. Inventory every public endpoint in Appendix B and detailed phase requirements. Implement Pydantic schemas, canonical /api/v1 router, error envelope, health endpoints, request IDs, types generation (OpenAPI JSON and generated TS types). Normalize /api/v1 exactly once, use generated types checked in with deterministic generator and CI drift check. Document all addenda A-1 through A-12, request bodies, query filters, enums, nullability, idempotency semantics, headers, CSRF header, cookies, role requirements, response status and example payloads. Add explicit typed provisional shapes for unspecified async playground jobs and other missing details or mark disabled/pending in docs; don't invent a silent conflicting API. Expose OpenAPI locally and publish docs/contracts to the repo. Contract can be used by frontend now. No generated type edits by hand.

### M1 — Backend foundation, identity and persistence
Create backend/, inference_service/, contracts/, docs/, tests and config with the proposed repository layout; preserve original notebook imports via compatible wrappers only when actually necessary. Implement PostgreSQL migrations with required relations, FK/index/unique constraints, workspace ownership, models/evaluations, comments/predictions/run snapshots/events, imports, feedback, settings, reports, audit and quota. Handle CSV source and nullable YouTube ID addendum. Define safe database startup and rollback/backup guidance. Implement auth/register/login/refresh/logout, GET/PATCH/DELETE me, persisted settings, role checks, rate limiting, user isolation and audit. Run migration from empty DB and test across two separate users and admin. Build test fixtures and demo mode separately from production; no default seeded real users or fake analytics. 

### M2 — Inference service and model lifecycle
Inspect actual predictor/branches before choosing existing model; keep original experimental baseline. Implement private resident service, model registry, artifact manifest/hash/revision validation, warmup/readiness, detailed probability ordering via final.classes_, language/empty/error outcomes, batch prediction, per-text/version cache with appropriate retention, internal authentication, bounded timeouts and no duplicate model loading per job. Existing frozen model is primary candidate. Benchmark only on available trusted artifact/hardware and log real results; if missing do not pretend. Provide reproducible packaging/training/evaluation commands and gold-set plan with no test leakage. Add public model metadata, actual metrics provenance, activation/rollback gate and admin actions; expose unverified state correctly. Implement single, sync batch and async prediction job endpoints; normal playground results are not persisted by default (async temporary results have expiry and owner scope). Tests include explicit test-double outcomes, unavailable artifact, unsupported input, class ordering, errors and model readiness.

### M3 — YouTube/CSV ingestion and analysis orchestration
Refactor collector into reusable service, strict URL and video ID parsing (watch, shorts, youtu.be, embed and live forms), metadata, paginated accessible comments with IDs/timestamps, optional replies only if contract permits, quota accounting and safe retries; no arbitrary URL fetching. Live YouTube calls guarded by policy and configured credentials; no secrets needed for CI. CSV upload/mapping/validation/preview/commit with row errors, BOM, file size/row limits, dedupe, title, optional timestamp fields, safe storage and expiry. Implement real Redis queues, Postgres-backed durable job states, worker heartbeats, checkpoints, reconciliation after crash/Redis loss, cancellation, quota pauses/resume, idempotency, restart recovery, warnings and no promotion of failed/cancelled runs. Create per-user video/dataset listing, validation, batch submission, archive/restore, reanalysis, history, run detail/events, retry/cancel and progress. Define POST /videos behavior for analyze=false explicitly without fabricating a queued run; reconcile with frontend contract notes. Test restart, duplicate submit, pagination, ownership, partial errors, quotas, cancellation, retry and concurrent run limits. Use recorded fake YouTube in tests and real CSV E2E when artifact is available. 

### M4 — Analytics and evidence
Implement dashboard, selected-run summaries, cross-video and run trends, comment explorer pagination and filters, evidence lookup by ids, comparison 2–4 runs, feedback submission/withdrawal and immutable predictions. Ensure actual count-derived shares, unknown nulls, timestamp coverage, comparable-window deltas, small sample/model/date/coverage caveats, and historical runs independent of current settings where required; document settings semantics. Topics via existing frozen embeddings with deterministic keyword-based labels, insufficient-data handling, evidence comment IDs, separate topic jobs. Recommendations only deterministic supported rules with visible thresholds/evidence, subject to data policy; no LLM-generated insights. Use conservative comparison interpretations: comment-level significance is exploratory, not proof of causal content effects; show sample sizes and caveats. Reports async CSV/PDF from authorized run snapshots, signed download, limits/truncation and expiry. 

### M5 — Admin, operations and integration readiness
Complete admin overview/runs/users/feedback/models, audit and secure activation, privacy/retention deletion, report storage, system health, readiness, queue metrics and structured logs. Compose stack (API, Postgres, Redis, workers, reconciler, inference; optional reverse proxy/ frontend profile only later) with migrations, health checks, persistent volumes, `.env.example` placeholders and no plaintext secret defaults for production. Include an explicit local dev/test configuration requiring no paid services; document real artifact and authorized credentials setup. Add CI for lint/type-check, pytest, migration, OpenAPI drift, container scan and frontend job conditional on frontend presence. Use recorded fixtures/test doubles only in testing or explicitly labeled demo. Prepare but do not apply Terraform or deploy. 

### M6 — Acceptance testing and handover
Run actual backend tests, contract tests, cross-user authorization matrix, migration tests against Postgres, worker recovery tests against Redis, report safety tests, security and build checks, and real end-to-end flow if trusted model artifact exists. Record commands, versions, exit results, failing/skipped tests and blockers; no claims about unexecuted tests. Provisional performance targets require benchmarks; do not guarantee. Frontend source not available is not a blocker for backend; real UI E2E is deferred to integration. Test all endpoint contracts against fixtures and OpenAPI. Keep working stack runnable and do not start unrelated work. 

## 5. Required handover files
- `contracts/openapi.json`, `contracts/api-types.ts`, deterministic regeneration command, contract tests and examples. 
- `docs/BACKEND_AUDIT.md` actual repo assessment, starting commit and differences vs blueprint.
- `docs/API_CONTRACT_NOTES.md` endpoint inventory, addenda, assumptions/conflicts, example payloads, frontend mapping, compatibility decisions, credentials/CSRF and error details.
- `docs/BACKEND_HANDOFF.md` actual module tree, local commands, DB migration/seed procedure, inference/artifact and queue setup, architecture, implemented modules, env flags, data modes, model limitations, compliance gates, known gaps, integration steps.
- `docs/ACCEPTANCE_MATRIX.md` map all original requirements, Appendix A AC-1..AC-13 and Appendix B acceptance criteria to backend verified / implemented but not verified / blocked / not applicable frontend / not implemented, with test evidence and no false passes.
- `docs/DECISIONS.md` decisions, user approvals outstanding, security/compliance and gold set requirements; `docs/TEST_REPORT.md` exact executed commands and test results; root README, Docker Compose and `.env.example`.

## 6. Definition of done and integration protocol
Backend code complete means all contract endpoints and real services are implemented, database/queue/auth/analytics and failure recovery are tested, model artifact readiness and live-policy guards behave honestly, and the integration contract is documented. A running fake/demo stack does not prove live inference, real collection, model accuracy, security or production readiness. Missing artifact, policy approval, gold set, email infrastructure or deployment credentials are explicit release blockers, not reasons to fabricate results. If environment cannot run Docker/Redis/Postgres/model, run available static/unit checks and identify unexecuted suites. Before integration, keep the frontend untouched; when AI Studio export is available, import only frontend files into `frontend/`, not over the repo root or backend. Compare `frontend/src/api/*` and `frontend/docs/*` to generated contracts, resolve mismatches explicitly, replace provisional types, set VITE_DATA_MODE=api and VITE_API_BASE_URL=/api/v1, verify actual API mode never falls back to demo. Serve same-origin via reverse proxy; run real UI Playwright tests with test doubles in CI and a controlled live acceptance test when authorized. Do not mark frontend implementation completed before import. Update project-wide acceptance matrix after integration.

At the end report implementation status per milestone, files changed, exact test evidence, commands to run, contract deviations, unresolved release gates and next integration steps. Begin by inspecting the repository, then implement; do not stop at the plan.

---

# Appendix A — Original technical lead engineering blueprint (reference)

# Creator Insights: Technical Lead Blueprint and AI Studio Prompt Pack

Prepared December 13, 2026 as Senior Technical Lead, Solution Architect, Full-Stack Engineer and ML Integration Engineer.

## 0. Read this first

**What I inspected.** A full clone of the Python repository (`CPF-CADT/social-media-sentiment-analysis`) and all four branches: `main`, `experiment/accuracy-85`, `label-fix`, `nlp/feature-extraction`. **What I could not inspect.** The AI Studio app: its robots policy blocks automated access, so section 2 relies on your brief plus the vanilla-JS prototype in the repo. Prompt 1.1 closes that gap from inside AI Studio.

**Six findings that change the plan**

1. **The backend is a 69-line in-memory mock** (`app.py`). Its dashboard numbers are literals: distribution 68.5 / 21.0 / 10.5, change +8.2, a six-week trend. Nothing is computed from comments.
2. **No trained model artifact exists on any branch.** No `.joblib`, `.pkl` or weights file; `.gitignore` excludes `models/` and `results/`. Training code for the ensemble (`pretrained_test.py`, `final_test.py`, `better_head.py`, `notebooks/final_model.ipynb`) is on `experiment/accuracy-85` and `nlp/feature-extraction`, not on `main`.
3. **The 85% target is not demonstrated.** Committed evidence: the TF-IDF + LinearSVC baseline scores 71.26% on test (`diagnostics/REPORT.md`). The stacked ensemble's only recorded figure is a hard-coded `EXPECTED_VALIDATION = 0.8151` in `final_test.py`; no test-split result is committed anywhere.
4. **Labels are not human-verified.** The `label-fix` branch documents a 'Codex-only v2' dataset with no human review. Accuracy against LLM labels is agreement with an LLM, not verified accuracy.
5. **The model is English-only; the audience is Cambodian.** The README targets Khmer and Romanized Khmer, but the report states no language ID is configured and every pretrained encoder in the predictor is English.
6. **YouTube API policy may conflict with product requirements** (long-term comment storage, derived metrics, aggregation). This needs a compliance decision before launch, not after (section 14).

**Decisions I need from you this week:** (a) which labels define 'verified accuracy'; (b) Khmer scope for v1; (c) compliance posture on stored YouTube data; (d) hosting target. Full list in section 14.

**How to use this document.** Part A (sections 1-14) is the engineering blueprint covering your 14 deliverables. Part B holds the AI Studio prompts, one per step, with a standing-rules block to paste at the top of each. Section 13 splits work between the Python repo (implement with OpenCode) and AI Studio.

---

# Part A: Technical blueprint

## 1. Current repository assessment

### 1.1 Branches

| Branch | Head | Diff vs main | What it holds | Action |
| --- | --- | --- | --- | --- |
| `main` | 03007e8 'clean up project' | n/a | Mock API, predictor module, collector CLI, notebooks (TF-IDF/word2vec/BGE + SVM/logistic), stale README | Base for all work |
| `experiment/accuracy-85` | a825c5d | 47 files, +38,143 / -11,377 | Ensemble training and scoring scripts, `diagnostics/REPORT.md`, `infra/` Terraform, `final_model.ipynb` | Cherry-pick scripts, report, infra |
| `nlp/feature-extraction` | a80da2d (PR #2 merge) | 40 files, +3,967 / -33,243 | Older snapshot of the same ensemble files plus an LSTM notebook | Do not merge; superseded |
| `label-fix` | 6581422 | 368 files, +179,972 / -41,993 | Relabeling pipeline, labeling guidelines v2, agreement sheets, `tests/`, `utils/sentiment_model.py` (from-scratch NB-SVM/TF-IDF model) | Cherry-pick guidelines, tests, scripts; never merge wholesale (annotation artifacts) |

### 1.2 Main-branch inventory

| Path | What it is | Verdict |
| --- | --- | --- |
| `app.py` | FastAPI mock: `/api/health` (returns mode mock), `/api/dashboard`, `/api/videos`, `/api/videos/{id}`, POST `/api/videos`, `/` | Becomes demo fixtures only |
| `static/index.html` | Vanilla-JS prototype, five nav items, encodes the mock contract | Retire after frontend integration |
| `utils/sentiment_predictor.py` | Stacked ensemble: TF-IDF LR + twitter-roberta sentiment + go\_emotions + bge-small + bge-large + e5-large heads, LR meta-learner. Frozen pretrained models, no LLM, no fine-tuning | Keep; move into inference service |
| `utils/collector.py` | YouTube Data API CLI collector with ID tracking and quota stop | Refactor into a service |
| `utils/bge_features.py`, `utils/sentiment_visuals.py` | Notebook helpers | Keep under `ml/`, not served |
| `data/commmnet_24k_split.csv` | Frozen train/validation/test assignment by comment ID | Keep |
| `data/video_links.csv` | 46 source video URLs with collected status | Keep as dataset provenance |
| `scripts/*.py` (four files) | Places index, road tiles, province boundaries, QAOA validation | Unrelated; delete |
| `README.md` | Describes a Streamlit MVP and Facebook scripts that are not in the tree | Rewrite |
| `requirements.txt` | fastapi, uvicorn, pydantic, nltk, textblob, groq, google-genai, httpx, contractions, sentence-transformers | Replace (section 12) |

### 1.3 Findings

| ID | Severity | Finding and evidence | Consequence |
| --- | --- | --- | --- |
| F-01 | Blocker | `app.py` stores `VIDEOS` in a Python list. POST `/api/videos` validates with substring tests for `youtube.com` / `youtu.be`, generates IDs as `new-{len(VIDEOS)}`, does not dedupe, and creates no job. The Processing video v4 already shows 76% positive. | Violates 'do not fabricate'. Replace entirely. |
| F-02 | Blocker | No model file on any branch. `SentimentModel.load()` needs one. Main's notebooks train BGE-base + LinearSVC, a different model from the predictor. | 'The existing model' is ambiguous. I treat the stacked ensemble as the candidate because `sentiment_predictor.py` calls itself the final model. |
| F-03 | Blocker | 85% unproven (see section 0, item 3). Ensemble validation target 81.51% sits about 3.5 points below 85%. | Business target at risk; plan an improvement and evaluation track (section 9). |
| F-04 | High | `label-fix/annotation/README.md`: current v2 uses the Codex label for every YouTube row with no human review. The main README roadmap says 'LLM-assisted labeling with human verification'. `LABELING_GUIDELINES.md` expects independent annotators A and B. | Define a human-adjudicated gold set before claiming verified accuracy. |
| F-05 | High | English-only models; no language ID (`diagnostics/REPORT.md`). `clean()` also deletes emojis, which are common in YouTube comments. | Khmer or mixed comments would be silently mis-scored. Need explicit unsupported-language handling. |
| F-06 | High | Splits are assigned by comment ID with no video, user or time grouping (REPORT section 1). Comments from one video can sit in both train and test. | Reported accuracy likely optimistic for new videos. Gold set must come from unseen videos. |
| F-07 | High | Inference runs five transformer forward passes per comment. `Features._cached` hashes the whole batch into one key, so it only hits on identical batches. `from_pretrained(name)` is not revision-pinned. Artifacts load through `joblib`, which can execute code. | Throughput must be benchmarked; per-text caching, pinned revisions and artifact hashing are required. |
| F-08 | High | `collector.py` reads config at import time, writes CSV and a text ID file, saves only title and comment text (no comment ID, author, date, likes, replies), collects top-level threads only, and imports `dotenv` and `googleapiclient` that `requirements.txt` omits. `extract_video_id` misses `/live/` links. | Cannot support Comment Explorer, trends or incremental refresh. Rewrite as a service. |
| F-09 | Medium | `requirements.txt` carries labeling-era packages (groq, google-genai, textblob, nltk) and omits runtime ones (torch, scikit-learn, joblib, regex, numpy only arrive transitively). | Unreproducible installs; LLM SDKs must not ship in the serving image. |
| F-10 | Medium | No tests on main (tests exist only on `label-fix`, for labeling tools). No CI directory. | Add from day one. |
| F-11 | Medium | `label-fix` README: training CSV is 28,698 rows including 4,698 external negatives marked CC BY-SA 4.0. | Share-alike obligations need legal review before commercial release. |
| F-12 | Info | Reusable assets: frozen-pretrained design (compliant with the no-fine-tuning rule), `clean()`, labeling guidelines, the split file, `infra/` Terraform (EC2 + EBS), the REPORT format as an evaluation template, the collector's resumable ID idea and quota handling. | Preserve and promote. |

## 2. Frontend architecture assessment

**Known from your brief:** React, TypeScript, Vite, Recharts, a typed API client, a mock-data mode, five pages (Overview, My Videos, Video Detail, Add Videos, Try the Model).

**Inferred from the repo prototype** (`static/index.html`, which almost certainly seeded the React app's mock contract): video objects carry `id, title, thumbnail, comments, positive, neutral, negative, analyzed, status, topics`, with status strings `Completed` / `Processing`, whole-number percentages, and display strings such as 'Today, 09:42 AM' in the `analyzed` field. The dashboard payload carries `trend` as parallel arrays per sentiment.

**Risks to verify in Prompt 1.1:**

- Does the client fall back to mock data when a request fails? (Must not in production.)
- Is mock mode chosen at build time, runtime, or by an env flag? Where does the demo label render?
- Are rounded integer percentages summed anywhere (they can total 99 or 101)?
- Are display strings (`analyzed`) parsed or compared? The real API will return ISO 8601 timestamps.
- Are thumbnails placeholders (the prototype uses Unsplash) rather than YouTube thumbnails?
- Router type, state management, and how the API base URL is configured.
- Whether AI Studio injects any key into client code. No secret may ever live in the frontend.

**Strategy:** keep every page and component; add one adapter layer (`src/api/adapters.ts`) that converts the new API's shapes into the props the existing components already consume. That is how existing design is preserved while the contract changes underneath.

## 3. Gap analysis

| # | Module | Exists today | Gap | Built in |
| --- | --- | --- | --- | --- |
| 1 | Auth and onboarding | Nothing | Register/login/refresh, onboarding, route guards, ownership | Both |
| 2 | Overview dashboard | Page + mock | Real aggregates, honest empty state, null deltas when no prior period | Both |
| 3 | Video submission and validation | Page + weak substring check | Canonical IDs, YouTube existence check, duplicates, per-URL results | Both |
| 4 | CSV import | Nothing | Upload, mapping, validation preview, row errors, commit | Both |
| 5 | Video management | List page + mock | Pagination, filter, sort, archive, reanalyze | Both |
| 6 | Video detail | Page + mock | Real distribution, trend, representative comments, run selector | Both |
| 7 | Comment Explorer | Nothing | Filtered, paginated comments with predictions and feedback | Both |
| 8 | Audience analytics, trends | Static arrays | Time-bucketed aggregates from stored predictions | Both |
| 9 | Video comparison | Nothing | Side-by-side runs with statistical caveats | Both |
| 10 | Playground (single, batch) | Page + mock | Real inference, batch limits, unscorable states | Both |
| 11 | Job tracking and history | Status string only | Persistent runs, stages, events, retry, cancel | Both |
| 12 | CSV and PDF reports | Nothing | Async generation, storage, signed download | Both |
| 13 | Prediction feedback | Nothing | Suggest-a-label flow feeding a review queue | Both |
| 14 | Settings | Local-only checkboxes in prototype | Persisted preferences honored by the API | Both |
| 15 | Model info and health | `/api/health` mock | Version, metrics provenance, dependency health | Both |
| 16 | Admin monitoring | Nothing | Queue depth, failed runs, quota, model activation | Both |
| 17 | Topics and recommendations | Hard-coded strings per video | Embedding clustering with evidence; rule-based recommendations | Repo first |

## 4. Proposed system architecture

```
Browser (React SPA from AI Studio)
   |  HTTPS, JSON, Bearer access token + httpOnly refresh cookie
   v
Reverse proxy (Caddy/Traefik, TLS) -----> static frontend files
   v
FastAPI `api`  (no torch)  <---- Postgres 16 (source of truth)
   |  enqueue                       ^
   v                                |
Redis (queues, rate limits) --> RQ workers `worker-collect`, `worker-report` (no torch)
                                    |  HTTP, private network
                                    v
                          `inference-service` (FastAPI, torch, model loaded once)
                                    |
                          model registry volume: models/<version>/{model.joblib, manifest.json, metrics.json}
```

### Key decisions

| ID | Decision | Why |
| --- | --- | --- |
| D-01 | Inference runs in a separate internal service; API and workers call it over HTTP | RQ's default worker forks a process per job, which would reload five transformer models every job. A resident service loads once, keeps torch out of the API and worker images, and serves the playground with low latency. |
| D-02 | Keep Redis + RQ for orchestration | Fits the constraint and the workload (coarse jobs, DB-tracked state). Postgres is the source of truth; Redis only carries work. Revisit Dramatiq, Arq or Celery only if we need chains, priorities or cron beyond RQ plus a small reconciler. |
| D-03 | Videos and comments are canonical and shared; ownership is a link (`user_videos`); analysis runs belong to a user | One YouTube fetch serves many users and saves quota. Users only ever see videos they own. |
| D-04 | Contract-first: FastAPI emits `contracts/openapi.json`; `contracts/api-types.ts` is generated and pasted into AI Studio prompts; CI fails on drift | Keeps frontend and backend synchronized. |
| D-05 | Demo mode is a server flag (`APP_MODE=demo`) with a persistent banner and response header `X-Data-Mode: demo`; production refuses to start with demo data | No silent fallback anywhere. |
| D-06 | Topics via embedding clustering and c-TF-IDF keywords; no LLM naming in v1 | Evidence-based, reproducible, and consistent with the no-fabrication rule. Decision pending (section 14). |
| D-07 | Bigint identity keys for high-volume tables (comments, predictions); UUIDs for user-facing resources | Index size and public-ID safety. |
| D-08 | Single-host Docker Compose first; scale workers independently later | Matches team size and the existing EC2 Terraform. |

## 5. Recommended repository and module structure

```
/
  backend/
    app/
      main.py  config.py  deps.py
      api/v1/ auth.py videos.py comments.py analytics.py compare.py predict.py
              imports.py runs.py reports.py feedback.py settings.py model.py admin.py health.py
      core/   security.py errors.py pagination.py logging.py ratelimit.py
      db/     base.py session.py models/*.py
      schemas/*.py            (Pydantic request/response models)
      services/
        youtube/ client.py video_identity.py collector.py quota.py
        ingestion.py dedupe.py aggregation.py topics.py recommendations.py
        csv_import.py reports.py feedback.py
      workers/ queues.py tasks_collect.py tasks_infer.py tasks_reports.py reconciler.py
      ml_client.py            (HTTP client to inference-service)
      demo/fixtures.py        (former app.py mock data, gated by APP_MODE=demo)
    alembic/  tests/  pyproject.toml
  inference_service/
    main.py  registry.py  predictor.py  language.py  tests/
  ml/
    train/ (pretrained_test.py, final_test.py, better_head.py)  eval/ evaluate.py
    notebooks/  annotation/  data/  diagnostics/
  contracts/ openapi.json  api-types.ts
  frontend/                   (synced export from AI Studio)
  infra/                      (Terraform from accuracy-85, extended)
  .github/workflows/
  docker-compose.yml  .env.example  README.md
```

**Concrete moves (so nothing breaks):**

- `utils/sentiment_predictor.py` to `inference_service/predictor.py`; leave `utils/sentiment_predictor.py` as a one-line re-export for notebooks.
- `utils/collector.py` to `backend/app/services/youtube/collector.py` plus `client.py`, `video_identity.py`, `quota.py`; keep a thin CLI at `scripts/collect_cli.py`.
- `app.py` to `backend/app/demo/fixtures.py`; delete `static/index.html` after Phase 2.
- Delete `scripts/build_places_index.py`, `build_road_tiles.py`, `download_province_boundaries.py`, `validate_qaoa_cvar.py`.
- Cherry-pick from `experiment/accuracy-85`: `pretrained_test.py`, `final_test.py`, `better_head.py`, `notebooks/final_model.ipynb`, `diagnostics/REPORT.md`, `infra/`. From `label-fix`: `annotation/LABELING_GUIDELINES.md`, `annotation/scripts/*`, `tests/*`.

## 6. Database design (PostgreSQL 16, Alembic migrations)

### 6.1 Entities

| Entity | Key columns | Constraints and notes |
| --- | --- | --- |
| `users` | id uuid PK, email citext, password\_hash (argon2id), display\_name, role (user, admin), status (active, disabled), onboarding\_completed\_at, created\_at, last\_login\_at | unique(email) |
| `refresh_tokens` | id, user\_id FK, family\_id, token\_hash, expires\_at, revoked\_at, replaced\_by, created\_at | rotation with reuse detection: reuse of a revoked token revokes the whole family |
| `user_settings` | user\_id PK/FK, include\_neutral bool, default\_date\_range, confidence\_threshold, exclude\_repeated\_text bool, timezone, updated\_at | one row per user; API reads these, not only the UI |
| `channels` | id, youtube\_channel\_id, title, fetched\_at | unique(youtube\_channel\_id) |
| `videos` | id uuid PK, youtube\_video\_id char(11), channel\_id FK, title, thumbnail\_url, published\_at, duration\_s, reported\_comment\_count, comments\_disabled, availability, metadata\_fetched\_at | unique(youtube\_video\_id): the canonical identity |
| `user_videos` | id, user\_id FK, video\_id FK, added\_via (url, csv), added\_at, archived\_at, latest\_completed\_run\_id FK | unique(user\_id, video\_id); every user-facing query joins through this table |
| `imports` | id uuid, user\_id, video\_id FK null, filename, sha256, row\_count, status (uploaded, validated, committed, failed), column\_mapping jsonb, error\_summary jsonb | file kept until committed or expired |
| `import_row_errors` | import\_id FK, row\_number, code, message | capped per import |
| `comments` | id bigint PK, video\_id FK, source (youtube, csv), external\_id, import\_id FK null, parent\_external\_id, is\_reply, author\_display\_name null, text\_original, text\_hash char(64), language\_code, published\_at null, like\_count null, reply\_count null, collected\_at, deleted\_upstream\_at | unique(video\_id, source, external\_id); index(video\_id, published\_at); index(video\_id, text\_hash) |
| `model_versions` | id uuid, name, version, artifact\_sha256, git\_commit, training\_dataset\_sha256, pretrained\_models jsonb (name to pinned revision), library\_versions jsonb, status (candidate, active, retired), activated\_at, activated\_by | exactly one active at a time (partial unique index) |
| `model_evaluations` | id, model\_version\_id FK, eval\_set\_id, eval\_set\_sha256, label\_source (human\_adjudicated, llm, mixed), n, accuracy, accuracy\_ci\_low, accuracy\_ci\_high, macro\_f1, per\_class jsonb, confusion jsonb, ece, evaluated\_at, report\_uri | activation gate reads the latest human\_adjudicated row |
| `analysis_runs` | id uuid, user\_id, video\_id, model\_version\_id, kind (full, incremental, rescore, import, playground), status, stage, checkpoint jsonb, comments\_total, comments\_scored, comments\_unscorable, comments\_unsupported, error\_code, error\_detail, idempotency\_key, parent\_run\_id, rq\_job\_id, heartbeat\_at, requested\_at, started\_at, finished\_at, resume\_after | unique(user\_id, idempotency\_key); index(status, heartbeat\_at) for the reconciler |
| `predictions` | id bigint, run\_id FK, comment\_id FK, model\_version\_id FK, status (scored, unscorable\_empty, unsupported\_language, error), label null, confidence null, p\_negative, p\_neutral, p\_positive, created\_at | unique(run\_id, comment\_id); immutable; also serves as run membership |
| `prediction_cache` | text\_hash, model\_version\_id, status, label, probs, created\_at | PK(text\_hash, model\_version\_id); skips repeat inference across runs and users |
| `run_aggregates` | run\_id PK, counts jsonb, mean\_confidence, low\_confidence\_count, computed\_at | frozen at completion so history never shifts |
| `run_daily_aggregates` | run\_id, bucket\_date, label, n | PK(run\_id, bucket\_date, label); basis is comment published\_at |
| `run_events` | id, run\_id, ts, level, stage, code, message, data jsonb | powers the job timeline |
| `topics` | id, run\_id, ordinal, keywords text\[\], label, size, sentiment\_counts jsonb, method, params jsonb | label is derived from keywords, never invented |
| `topic_comments` | topic\_id, comment\_id, rank | the evidence for every topic |
| `recommendations` | id, run\_id, rule\_id, severity, text, evidence jsonb | evidence holds metrics, topic ids, comment ids; rows without evidence are rejected by a check constraint |
| `prediction_feedback` | id, prediction\_id FK, user\_id, suggested\_label, note, status (pending, accepted, rejected), reviewed\_by, reviewed\_at | unique(prediction\_id, user\_id) |
| `reports` | id, user\_id, kind (csv\_comments, csv\_summary, pdf\_summary, pdf\_comparison), params jsonb, status, storage\_key, sha256, size\_bytes, created\_at, expires\_at |  |
| `saved_comparisons` | id, user\_id, name, run\_ids uuid\[\], created\_at | optional convenience |
| `youtube_quota_usage` | date\_pt, user\_id null, units\_used | global row (user null) plus per-user rows |
| `audit_log` | id, user\_id null, action, target\_type, target\_id, ip\_hash, ts, data jsonb | auth events, admin actions, model activation |

### 6.2 Relationships

- user 1-N user\_videos N-1 video; video 1-N comments; video 1-N analysis\_runs (each owned by one user).
- analysis\_run 1-N predictions N-1 comment; run N-1 model\_version; run 1-1 run\_aggregates; run 1-N topics, recommendations, run\_events.
- prediction 1-N prediction\_feedback; model\_version 1-N model\_evaluations.

### 6.3 Rules the schema enforces

- **History survives reanalysis.** A new analysis is always a new `analysis_runs` row with its own `predictions`. Nothing is updated in place. `user_videos.latest_completed_run_id` moves forward; older runs stay queryable.
- **Every prediction names its model version and run** (both NOT NULL).
- **Deduplication is by identity.** YouTube comments dedupe on `(video_id, 'youtube', external_id)`. CSV rows without an ID get a synthetic `external_id` derived from the normalized text, published\_at and row author, so re-importing the same file does not double-count. Identical text from different authors is kept and counted in a `text_repeat_count`; the `exclude_repeated_text` setting controls whether aggregates collapse it.
- **Ownership is enforced in SQL, not only in handlers:** repository functions take `user_id` as a required argument.
- **No secrets in the database.** The YouTube API key lives in server environment only.

## 7. API contract (`/api/v1`)

### 7.1 Conventions

- JSON over HTTPS. Timestamps ISO 8601 UTC. IDs are UUID strings except comments and predictions (integers).
- Sentiment values are lowercase: `negative`, `neutral`, `positive`. The adapter converts to the capitalized labels the current UI shows.
- **Counts plus fractions, never pre-rounded percentages.** `shares` are fractions 0 to 1 computed over scored comments, or `null` when nothing is scored. The UI rounds for display with largest-remainder so labels sum to 100.
- Unknown is `null`, never `0` and never a placeholder.
- Cursor pagination: `?limit=50&cursor=...` returns `{ items, next_cursor, total? }`; `total` only with `include_total=true`.
- Headers: `X-Request-ID` on every response; `X-Data-Mode: production | demo`; `Idempotency-Key` on POST /videos, /imports/{id}/commit, /reports, /videos/{id}/runs.
- Auth: `Authorization: Bearer <access token>`; refresh via httpOnly cookie.

```ts
type Sentiment = 'negative' | 'neutral' | 'positive';
type RunStatus = 'queued' | 'collecting' | 'analyzing' | 'aggregating' | 'completed'
  | 'completed_with_warnings' | 'failed' | 'paused_quota' | 'cancelled';

interface ApiError { error: { code: string; message: string; details?: Record<string, unknown>; request_id: string } }
interface Page<T> { items: T[]; next_cursor: string | null; total?: number }

interface SentimentSummary {
  scored: number;
  counts: { negative: number; neutral: number; positive: number; unscorable: number; unsupported_language: number };
  shares: { negative: number | null; neutral: number | null; positive: number | null };
  mean_confidence: number | null;
  low_confidence_count: number;
  confidence_threshold: number;
}
interface Progress { collected: number; reported_total: number | null; scored: number; percent: number | null }
interface RunBrief {
  id: string; video_id: string; status: RunStatus; stage: string | null; kind: string;
  progress: Progress; model_version: string | null;
  requested_at: string; started_at: string | null; finished_at: string | null;
  error_code: string | null; resume_after: string | null;
}
interface VideoSummary {
  id: string; youtube_video_id: string; url: string; title: string | null;
  channel_title: string | null; thumbnail_url: string | null; published_at: string | null;
  comments_collected: number; archived: boolean; added_at: string;
  latest_run: RunBrief | null;
  summary: SentimentSummary | null;   // latest COMPLETED run only
}
interface PredictionResult {
  status: 'scored' | 'unscorable_empty' | 'unsupported_language' | 'error';
  label: Sentiment | null; confidence: number | null;
  probabilities: Record<Sentiment, number> | null; low_confidence: boolean;
}
interface CommentItem {
  id: number; youtube_comment_id: string | null; text: string; author_display_name: string | null;
  published_at: string | null; like_count: number | null; reply_count: number | null;
  is_reply: boolean; language: string | null; text_repeat_count: number;
  prediction: (PredictionResult & { id: number; model_version: string }) | null;
  feedback: { status: 'pending' | 'accepted' | 'rejected'; suggested_label: Sentiment } | null;
}
interface TrendPoint { bucket_start: string; scored: number; counts: Record<Sentiment, number>; shares: Record<Sentiment, number | null> }
interface TrendResponse { run_id: string; granularity: 'day' | 'week' | 'month'; basis: 'comment_published_at';
  points: TrendPoint[]; coverage: { with_timestamp: number; total: number } }
interface Topic { id: string; label: string; keywords: string[]; size: number; share_of_scored: number;
  sentiment_counts: Record<Sentiment, number>; evidence_comment_ids: number[] }
interface Recommendation { id: string; rule_id: string; severity: 'info' | 'attention' | 'action'; text: string;
  evidence: { metrics: Record<string, number>; topic_ids: string[]; comment_ids: number[] } }
interface Caveat { code: 'DIFFERENT_MODEL_VERSION' | 'SMALL_SAMPLE' | 'DIFFERENT_DATE_RANGE' | 'LOW_COVERAGE'; message: string }
```

### 7.2 Endpoints

| Group | Method and path | Purpose, request, response |
| --- | --- | --- |
| Auth | POST `/auth/register` | `{ email, password, display_name }` returns `{ user, access_token }` and sets the refresh cookie |
|  | POST `/auth/login`, `/auth/refresh`, `/auth/logout` | login returns `{ user, access_token }`; refresh rotates; logout revokes the family |
|  | GET `/me`, PATCH `/me` | profile; `onboarding_completed` flag |
| Settings | GET, PATCH `/me/settings` | `{ include_neutral, default_date_range, confidence_threshold, exclude_repeated_text, timezone }` |
| Dashboard | GET `/dashboard?range=30d` | `{ videos_analyzed, comments_analyzed, summary: SentimentSummary or null, change: { metric, delta_points: number or null, window }, trend: TrendResponse-shaped across videos, top_videos: VideoSummary[], recent_runs: RunBrief[] }`; `change.delta_points` is `null` unless two comparable windows exist |
| Videos | POST `/videos/validate` | `{ urls: string[] }` returns per-URL `{ input, canonical_video_id, status: valid / invalid_format / duplicate_in_request / already_added / unavailable / comments_disabled, title, thumbnail_url }` |
|  | POST `/videos` | `{ urls: string[], analyze: boolean }` returns 202 `{ results: [{ input, outcome: queued / already_added / rejected, video_id, run_id, reason_code }] }` |
|  | GET `/videos?q=&status=&sort=&archived=` | `Page<VideoSummary>` |
|  | GET `/videos/{id}` | `VideoSummary` plus `runs: RunBrief[]` |
|  | DELETE `/videos/{id}` | archives for this user (soft); runs and history retained |
|  | POST `/videos/{id}/runs` | `{ mode: incremental / full / rescore_with_active_model }` returns 202 `RunBrief` |
| Comments | GET `/videos/{id}/comments` | filters: `run_id, sentiment[], min_confidence, max_confidence, q, published_from, published_to, min_likes, is_reply, language, has_feedback, status`; sort: `published_at, like_count, confidence`; returns `Page<CommentItem>` |
| Analytics | GET `/runs/{id}/summary` | `SentimentSummary` |
|  | GET `/runs/{id}/trend?granularity=` | `TrendResponse` |
|  | GET `/runs/{id}/topics`, POST `/runs/{id}/topics` | `{ status: not_generated / generating / ready / insufficient_data, topics: Topic[] }`; POST starts generation (202) |
|  | GET `/runs/{id}/recommendations` | `{ items: Recommendation[] }`, only rows with evidence |
| Compare | GET `/compare?run_ids=a,b,c` (2 to 4) | `{ items: [{ video, run_id, summary, trend, topics }], caveats: Caveat[] }` |
| Runs | GET `/runs?status=&video_id=` | `Page<RunBrief>` |
|  | GET `/runs/{id}`, GET `/runs/{id}/events` | detail; ordered timeline |
|  | POST `/runs/{id}/cancel`, POST `/runs/{id}/retry` | 202; cancel is cooperative |
| Imports | POST `/imports` (multipart: file, optional video\_id) | 201 `{ id, detected_columns, suggested_mapping, preview_rows, row_count, errors_preview }` |
|  | PATCH `/imports/{id}/mapping`, POST `/imports/{id}/commit` | commit returns 202 `RunBrief`; limits in section 14 |
| Playground | POST `/predict` | `{ text }` returns `{ prediction: PredictionResult, model_version }` |
|  | POST `/predict/batch` | `{ texts: string[] }` (max 100) returns `{ items: PredictionResult[], model_version }` |
|  | POST `/predict/jobs`, GET `/predict/jobs/{id}` | up to 5,000 texts; async; results paginated |
| Feedback | POST `/predictions/{id}/feedback` | `{ suggested_label, note? }` returns 201 |
|  | DELETE `/predictions/{id}/feedback` | withdraw own feedback |
| Reports | POST `/reports` | `{ kind, run_ids, filters }` returns 202 `Report` |
|  | GET `/reports`, GET `/reports/{id}`, GET `/reports/{id}/download` | status; short-lived signed download |
| Model | GET `/model` | active version, training date, evaluation provenance (`label_source`, n, accuracy with CI, whether the 85% target is verified), supported languages |
| Health | GET `/health` | public: `{ status, mode: production / demo, model_loaded, model_version }` |
|  | GET `/health/live`, `/health/ready` | process liveness; readiness checks DB, Redis, inference service |
| Admin | GET `/admin/overview` | queue depth, runs by status, failures 24h, YouTube quota used today (PT), inference latency |
|  | GET `/admin/runs`, POST `/admin/runs/{id}/requeue` | cross-user monitoring |
|  | GET `/admin/users`, PATCH `/admin/users/{id}` | disable, role change; audited |
|  | GET `/admin/feedback`, PATCH `/admin/feedback/{id}` | review queue |
|  | GET `/admin/models`, POST `/admin/models/{id}/activate` | blocked unless the evaluation gate passes (section 9); override needs a reason and is audited |

### 7.3 Error codes

`VALIDATION_ERROR` (422), `UNAUTHENTICATED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404, also returned for videos the user does not own), `CONFLICT` (409), `PAYLOAD_TOO_LARGE` (413), `RATE_LIMITED` (429 with Retry-After), `YOUTUBE_VIDEO_UNAVAILABLE`, `YOUTUBE_COMMENTS_DISABLED`, `YOUTUBE_QUOTA_EXHAUSTED`, `MODEL_UNAVAILABLE` (503), `INFERENCE_TIMEOUT` (504).

## 8. Background processing and failure recovery

### 8.1 Pipeline

| Stage | Run status | Work | Checkpoint |
| --- | --- | --- | --- |
| 1. Validate | queued | Re-check ownership, active model exists, per-user concurrency limit | none |
| 2. Metadata | collecting | `videos.list` (up to 50 IDs per call, 1 unit) updates title, thumbnail, reported count, availability | metadata\_fetched\_at |
| 3. Collect | collecting | `commentThreads.list` pages of 100 (1 unit per page), upsert comments by identity; incremental runs stop at the first already-known ID when ordered by time | `checkpoint.next_page_token`, comments collected, written per page |
| 4. Score | analyzing | Chunks of 256 comments to the inference service; cache lookup by `(text_hash, model_version)` first; insert predictions idempotently on `(run_id, comment_id)` | `checkpoint.score_cursor` (last comment id) |
| 5. Aggregate | aggregating | Write `run_aggregates` and `run_daily_aggregates` in one transaction | none; recomputable |
| 6. Finalize | completed | Move `latest_completed_run_id`; emit event |  |

Topics, recommendations and reports are separate jobs triggered after completion, so a topic failure never fails a run.

### 8.2 Failure matrix

| Failure | Detection | Handling | User sees |
| --- | --- | --- | --- |
| YouTube 5xx or network error | exception in client | RQ retry with backoff (30s, 2m, 10m, 30m), max 4 | status unchanged, event logged |
| Quota exhausted | `quotaExceeded` in error body | status `paused_quota`; `resume_after` = next midnight Pacific; reconciler re-enqueues from checkpoint | 'Paused: daily YouTube quota reached. Resumes automatically.' |
| Comments disabled or video private or deleted | `commentsDisabled`, `forbidden`, empty `items` on metadata | terminal `failed` with specific `error_code`; no retry | specific message with the reason |
| Worker crash or deploy | `heartbeat_at` older than 5 minutes with a non-terminal status | reconciler (runs every minute) re-enqueues from checkpoint; stage code is idempotent | progress continues; event 'recovered' |
| Inference service down | HTTP error or timeout | retry with backoff; after 4 failures run becomes `failed` with `MODEL_UNAVAILABLE` and the checkpoint is kept for manual retry | 'Analysis stopped; retry available' |
| Poison comment (inference error on one item) | per-item status `error` in response | row stored with `status=error`; run ends `completed_with_warnings` if under 2% of comments, else `failed` | warnings count shown |
| Duplicate submit | `Idempotency-Key` or an in-flight run for the same user and video | return the existing run (200) | no duplicate work |
| Redis data loss | queued jobs vanish | reconciler finds `queued` runs older than 2 minutes with no `rq_job_id` in Redis and re-enqueues | none |
| Cancel | `POST /runs/{id}/cancel` sets flag | worker checks the flag between pages and chunks, finishes cleanly, status `cancelled`, partial data retained but not promoted to `latest_completed_run_id` | 'Cancelled' |

### 8.3 Operating rules

- Postgres is the source of truth; losing Redis loses no data, only queued work, which the reconciler restores.
- Redis runs with AOF enabled. Queues: `collect`, `score`, `reports`, `topics`, each with its own concurrency.
- Per-user limits: 3 concurrent runs, daily YouTube-unit budget, and API rate limits; a global YouTube budget guard stops new collection at 90% of daily quota and reserves the rest for retries.
- Quota arithmetic (default 10,000 units per day, resets at midnight Pacific; `commentThreads.list` and `videos.list` cost 1 unit per call per Google's published table): at 100 threads per page, one day's budget is theoretically on the order of a million top-level comments if nothing else spends it. Treat that as a ceiling, not a plan, and track real use in `youtube_quota_usage`.
- Reanalysis modes: `incremental` collects only new comments and scores them; `full` re-collects everything; `rescore_with_active_model` reuses stored comments and creates a fresh run under the new model. All three create new runs, so the previous results stay readable.

## 9. Machine learning inference integration

### 9.1 Principle

The stacked ensemble in `utils/sentiment_predictor.py` is the sentiment engine. It uses frozen pretrained models as feature extractors and trains only scikit-learn heads, so it respects both 'no LLM' and 'no fine-tuning'. Its model logic stays as is; the changes below are about serving it honestly.

### 9.2 Required changes to the existing predictor

| # | Change | File | Why |
| --- | --- | --- | --- |
| M-1 | Add `predict_detailed()` returning per-class probabilities in `final.classes_` order, plus a status field | `inference_service/predictor.py` | `predict()` returns only the top label and confidence |
| M-2 | Replace `EMPTY_LABEL = 'Neutral'` with status `unscorable_empty` and a null label | same | An emoji-only comment currently becomes a Neutral prediction with confidence 0.0, which would inflate Neutral counts |
| M-3 | Add a script-based language gate (`inference_service/language.py`): if the share of alphabetic characters in non-Latin scripts (Khmer block U+1780 to U+17FF first) exceeds a configured threshold, return `unsupported_language` | new | Models are English-only; Khmer must never receive a confident label. Romanized Khmer cannot be detected this way; document it as a known limitation |
| M-4 | Replace the batch-level `_cached` key with per-text caching (service memory plus the `prediction_cache` table) | same | Current key hashes the whole batch, so reuse is nearly zero |
| M-5 | Pin a `revision=` for all five pretrained models; run with `HF_HUB_OFFLINE=1` and weights baked into the model volume | same | Reproducibility and no runtime downloads |
| M-6 | Load artifacts only from the read-only registry volume and verify `artifact_sha256` from `manifest.json` before `joblib.load` | `registry.py` | joblib files can run code |
| M-7 | Record exact scikit-learn, torch, transformers, sentence-transformers and numpy versions in the manifest and refuse to load on mismatch | `registry.py` | pickled sklearn objects are version-sensitive |
| M-8 | Add `POST /v1/embed` using the already-loaded bge-small encoder for topic clustering | `main.py` | Keeps torch out of workers |

### 9.3 Internal inference API

```ts
// POST /v1/predict   headers: X-Internal-Token
interface PredictRequest { request_id: string; texts: string[] }          // 1 to 256 items
interface PredictResponse { model_version: string; items: PredictionResult[] }
// GET /v1/model  -> { version, artifact_sha256, pretrained: Record<string, string>, loaded_at }
// GET /health/ready -> 200 only after all five encoders are loaded and a warm-up batch has run
// POST /v1/embed -> { vectors: number[][] }   // bge-small, normalized
```

One replica to start. Network access limited to the private compose network.

### 9.4 Throughput and sizing

Every comment passes through five transformer encoders. I have no measured throughput for this code, so Phase 2 includes a benchmark task: comments per second at batch sizes 32 and 256, on CPU and, if available, GPU, plus resident memory. Capacity, host size and worker concurrency are set from those numbers. Provisional goal, to be confirmed: a 10,000-comment run completes within 30 minutes on the production host. If the ensemble misses that on CPU, options in order: GPU host, drop the heaviest encoder only if gold-set accuracy stays at or above target, or run inference asynchronously with an honest progress display.

### 9.5 Confidence semantics

The confidence is the meta-learner's top class probability. It is a model score, not a guarantee. Each evaluation records expected calibration error. The default `confidence_threshold` for 'low confidence' is chosen from the gold set: the lowest threshold above which accuracy meets the target. Until a gold set exists the UI shows the raw score labelled 'model confidence' and the threshold setting defaults to 0.60 with a note that it is uncalibrated.

### 9.6 Verified accuracy and the activation gate

The 85% target is only 'verified' under these conditions:

- A **gold set** of at least 1,500 comments (about 1,224 are needed for a 95% interval of plus or minus 2 points at 85%) drawn from videos that appear in no training or validation data, sampled at the natural class mix.
- Each comment labeled independently by two humans following `LABELING_GUIDELINES.md` v2; a third adjudicates disagreements; Cohen's kappa is reported.
- The set is frozen, hashed (`eval_set_sha256`), stored privately, and never used for training, tuning, relabeling or feedback learning.
- Report accuracy with a Wilson 95% interval, macro-F1, per-class recall, confusion matrix and calibration error. At 4,801 test comments the interval is already about plus or minus 1 point, so a result near 85% needs the interval shown.
- **Gate:** `POST /admin/models/{id}/activate` requires the latest `human_adjudicated` evaluation to show accuracy at or above 0.85. Proposed secondary floor, needing your approval: no class recall below 0.60 (the SVM baseline's negative recall is 0.455).
- A model below the gate can be activated as unverified only with a written override; the Model page then reads 'Accuracy target not yet verified'. The UI never states 85% otherwise.

**If the ensemble stays under 85%**, the repo-only improvement track, in order of expected value: (1) human-review the label disagreements the `label-fix` pipeline already flags, since label noise caps accuracy; (2) switch to video-grouped splits; (3) treat emojis as features instead of deleting them in `clean()`; (4) collect labeled data from the feedback queue and low-confidence comments, kept strictly separate from the gold set; (5) stronger heads on the frozen embeddings; (6) report accuracy at coverage (abstaining below a confidence level) as a clearly labeled secondary metric, never as the headline.

### 9.7 Model lifecycle

Train in `ml/train/` to `models/<version>/{model.joblib, manifest.json, metrics.json}`; upload to the private bucket; commit the hash to `models/registry.json`; `ml/eval/evaluate.py` writes the evaluation row; CI `ml-gate` checks it; an admin activates; the inference service reloads. New runs use the new version. Old runs keep theirs.

### 9.8 Topics and recommendations (no LLM)

- **Topics:** embed scored English comments with `/v1/embed`; cluster with HDBSCAN (KMeans fallback); keywords from c-TF-IDF; topic label is the top three keywords; a cluster must hold at least max(10, 1% of scored comments) or the status is `insufficient_data`; per-topic sentiment mix comes from stored predictions; evidence is the five comments nearest each centroid.
- **Recommendations** are deterministic rules with documented thresholds, each storing its evidence:
  - R1: negative share at or above 25% with at least 200 scored comments.
  - R2: a topic holding at least 10% of comments with positive share at or above 70%.
  - R3: positive share down 10 points or more between the last three and previous three trend buckets, each bucket with at least 50 scored comments.
  - R4: 20% or more of comments unsupported-language, so the sentiment covers only part of the audience.
  - R5: a difference between two compared videos with two-proportion z-test p below 0.05.
- Thresholds are configuration, shown in the UI's 'how this was calculated' panel.

## 10. Security and authentication architecture

| Area | Design |
| --- | --- |
| Passwords | argon2id; minimum 10 characters; login limited to 5 attempts per minute per IP and per email, with exponential backoff |
| Sessions | 15-minute access token held in memory only; 14-day refresh token in an httpOnly, Secure, SameSite=Lax cookie scoped to `/api/v1/auth`; rotation on every use; reuse of a revoked token revokes the whole family |
| CSRF | refresh and logout require a custom header and a matching Origin; the API itself uses bearer tokens, so it is not cookie-authenticated |
| Origins | Deploy app and API under one registrable domain so SameSite cookies work. CORS allowlist of exact origins; credentials allowed only for those. A development origin for AI Studio previews is listed separately and disabled in production |
| Authorization | Object-level checks in repository functions via `user_videos` and `analysis_runs.user_id`; other users' resources return 404; `admin` role for `/admin/*`; every admin action audited |
| Secrets | `YOUTUBE_API_KEY`, database URL, JWT secret and internal inference token exist only in server environment or a secret manager; never in the repo, logs, frontend or AI Studio prompts. Restrict the YouTube key to the YouTube Data API and the server's IP |
| Input handling | Parse video URLs with a strict host and path allowlist and extract the 11-character ID; never fetch user-supplied URLs (no SSRF). CSV: size and row limits, UTF-8 with BOM handling, header validation. All exports neutralize spreadsheet formulas by prefixing cells that start with `=`, `+`, `-`, `@`, tab or carriage return |
| Rate limits | Redis sliding window: auth 5/min, predict 30/min per user, writes 60/min, reports 10/hour, imports 5/hour |
| Transport and headers | TLS only, HSTS, CSP (`script-src 'self'`, `connect-src` limited to the API), `X-Content-Type-Options`, frame denial |
| Privacy | Author display names are not stored by default (`STORE_AUTHOR_NAMES=false`). Account deletion removes user data within 30 days. Privacy policy states YouTube API Services use and links Google's privacy policy |
| Logging | Structured JSON with `request_id`; no tokens, passwords or full comment text at INFO |
| Supply chain | Pinned dependencies, `pip-audit`, `npm audit`, Dependabot, image scanning with Trivy, secret scanning with gitleaks |
| Demo safety | Startup fails if `APP_ENV=production` and `APP_MODE=demo`, unless a separate, clearly branded demo deployment sets `ALLOW_DEMO_IN_PROD=true` |

## 11. Testing strategy and acceptance criteria

### 11.1 Layers

| Layer | Scope | Tooling |
| --- | --- | --- |
| Unit | URL canonicalization, dedupe keys, aggregation math, rules R1 to R5, language gate | pytest |
| Contract | Every endpoint against `openapi.json`; fuzz with Schemathesis; generated TS types compile against the frontend | Schemathesis, `tsc --noEmit` |
| Integration | API with real Postgres and Redis | pytest, testcontainers |
| YouTube client | Recorded fixtures for success, comments disabled, quota exceeded, private video, pagination; no live API calls in CI | vcrpy or saved JSON |
| Worker and recovery | Kill a worker mid-run; Redis flush; duplicate submit; cancel; quota pause and resume | pytest with real queues |
| ML | Golden-prediction fixture (about 50 comments, fixed tolerance); evaluation script against the gold set; unscorable and unsupported-language paths | pytest, `ml/eval/evaluate.py` |
| Frontend | Components, adapters, states | Vitest, React Testing Library, MSW using generated types |
| End to end | Register, add video, watch run, explore comments, compare, export, against a compose stack with a fake YouTube service | Playwright |
| Accessibility | All pages | axe-core in Playwright, manual keyboard and screen-reader pass |
| Performance | List, detail and comment endpoints on a seeded database | k6 |
| Security | Per-endpoint cross-user matrix, rate limits, upload abuse | pytest, bandit, ZAP baseline |

### 11.2 Global acceptance criteria

| ID | Criterion | How verified |
| --- | --- | --- |
| AC-1 | No fabricated data: with an empty database every page shows an honest empty state and no invented numbers | e2e on a fresh stack |
| AC-2 | Production never mocks silently: stopping the API produces an error state, not demo data | e2e |
| AC-3 | Contract drift fails CI | CI job diffing `contracts/*` |
| AC-4 | Every prediction row has `run_id` and `model_version_id` | schema constraints plus test |
| AC-5 | Reanalysis keeps history: two runs on one video remain queryable and unchanged | integration |
| AC-6 | Ownership: user B gets 404 on every user A resource across all endpoints | generated matrix |
| AC-7 | Recovery: worker killed mid-collection resumes without duplicate comments or predictions | integration |
| AC-8 | Quota exhaustion pauses and later resumes the run | integration with fake clock |
| AC-9 | Unsupported-language and empty comments never receive a sentiment label | ML test |
| AC-10 | The Model page shows 'verified' only when the latest human-adjudicated evaluation is at or above 0.85 | API test |
| AC-11 | No secret appears in the repo, frontend bundle, logs or API responses | gitleaks, bundle grep |
| AC-12 | No critical axe violations on any page; every flow operable by keyboard | Playwright axe |
| AC-13 | Provisional: list and detail endpoints p95 under 300 ms on a database with 1 million comments | k6 |

## 12. Deployment and CI/CD

### 12.1 Runtime

- Images: `api` and `worker` (same slim Python base, no torch), `inference` (CPU torch wheel, model volume mounted read-only), `frontend` (static files behind Caddy), plus Postgres 16 and Redis 7 with AOF.
- Compose services: `caddy, api, worker-collect, worker-score, worker-reports, reconciler, inference, postgres, redis`. Health checks on all; `api` waits on migrations.
- Migrations: a one-shot `alembic upgrade head` container before `api`; use expand-then-contract changes so the previous image still runs after rollout.
- Hosting: begin on one VM by extending `infra/` (EC2 and EBS from `experiment/accuracy-85`); add ports 80/443, an Elastic IP, an S3-compatible bucket for uploads, reports and model artifacts. Size memory from the Phase 2 benchmark; the five transformer encoders dominate it.

### 12.2 Dependencies

- `backend/requirements.txt`: fastapi, uvicorn\[standard\], pydantic v2, pydantic-settings, sqlalchemy 2, alembic, psycopg 3, redis, rq, httpx, google-api-python-client, pyjwt, argon2-cffi, python-multipart, orjson, structlog, prometheus-client, reportlab (PDF; no system packages). Remove groq, google-genai, nltk and textblob from anything that ships.
- `inference_service/requirements.txt`: torch (CPU), transformers, sentence-transformers, scikit-learn, joblib, regex, contractions, numpy, fastapi, uvicorn, all exact-pinned and mirrored in the model manifest.
- `ml/requirements.txt`: training extras (pandas, matplotlib, wordcloud, notebooks).

### 12.3 GitHub Actions

| Workflow | Trigger | Steps |
| --- | --- | --- |
| `ci.yml` | every PR | ruff and mypy; pytest with Postgres and Redis services; export OpenAPI and regenerate `api-types.ts`, fail on diff; frontend `npm ci`, lint, Vitest, `tsc`, build (fails if `VITE_USE_MOCK` is set for a production build); gitleaks, pip-audit, npm audit |
| `e2e.yml` | PR to main, nightly | compose stack with fake YouTube service; Playwright with axe |
| `ml-gate.yml` | changes under `ml/` or `inference_service/`, manual | fetch artifact and private gold set, run `evaluate.py`, write evaluation, fail activation below 0.85 |
| `release.yml` | tag `v*` | build and scan images, push, deploy to staging, manual approval to production |

### 12.4 Operations

- Metrics at `/metrics`: queue depth and age, run duration by stage, failures by `error_code`, inference latency and throughput, YouTube units used. Alerts: queue age over 10 minutes, failed-run spike, inference not ready, quota over 80%, disk over 80%.
- Nightly `pg_dump` to the bucket, encrypted; restore drill each quarter; model artifacts and the gold set are backed up separately.
- Frontend: built from `frontend/` with `VITE_API_BASE_URL` only; no mock flag in production builds.

## 13. Prioritized implementation backlog

**Rule of delegation.** Anything touching secrets, the database, queues, the model, tests that need services, CI or infrastructure is built **in the Python repo** (implement with OpenCode). Google AI Studio only builds UI inside the existing React app against a contract that already works. A backend step must be merged and contract-tested before the AI Studio prompt that depends on it is run.

### 13.1 Repo tasks (Python repository)

| ID | Task | Main files | Depends on | Size | Pri |
| --- | --- | --- | --- | --- | --- |
| R-01 | Hygiene: delete four unrelated scripts, rewrite README, add `.env.example`, cherry-pick scripts, report, infra and guidelines from the other branches | `scripts/*`, `README.md`, `.gitignore` | none | S | P0 |
| R-02 | Gold-set plan: sampling script from unseen videos, annotation sheets from guidelines v2, agreement report | `ml/eval/sample_gold.py`, `annotation/` | decision U-1 | M (human time dominates) | P0 |
| R-03 | Reproduce the ensemble: run `pretrained_test.py` and `final_test.py`, package artifact plus `manifest.json`, pin revisions and library versions | `ml/train/*`, `models/registry.json` | R-01 | M | P0 |
| R-04 | `evaluate.py`: metrics, Wilson CI, calibration, confusion matrix, `model_evaluations` writer | `ml/eval/evaluate.py` | R-02, R-03 | M | P0 |
| R-05 | Inference service with M-1 to M-8, benchmark report | `inference_service/*` | R-03 | L | P0 |
| R-06 | Backend skeleton: config, session, Alembic, error envelope, request IDs, `/health`, OpenAPI export, demo fixtures from `app.py` | `backend/app/*`, `contracts/` | R-01 | M | P0 |
| R-07 | Contract v0.1: Pydantic schemas for section 7, generated `api-types.ts` | `backend/app/schemas/*`, `contracts/*` | R-06 | S | P0 |
| R-08 | Video identity and YouTube client (collector refactor), quota accounting, recorded fixtures | `backend/app/services/youtube/*` | R-06 | M | P1 |
| R-09 | Core tables and migrations: users, videos, user\_videos, comments, runs, predictions, aggregates, events, model\_versions | `backend/app/db/models/*`, `alembic/` | R-06 | M | P1 |
| R-10 | RQ pipeline with checkpoints, idempotency, reconciler, cancel, events | `backend/app/workers/*`, `services/ingestion.py` | R-05, R-08, R-09 | L | P1 |
| R-11 | Endpoints: videos, validate, runs, dashboard, predict, predict/batch | `backend/app/api/v1/*` | R-10 | L | P1 |
| R-12 | Aggregation, trend and comment queries with indexes; trigram or tsvector search | `services/aggregation.py`, `api/v1/comments.py` | R-11 | M | P1 |
| R-13 | Auth, refresh rotation, rate limits, ownership layer, audit log | `core/security.py`, `core/ratelimit.py`, `api/v1/auth.py` | R-09 | L | P1 |
| R-14 | CSV import service with mapping, preview, row errors | `services/csv_import.py`, `api/v1/imports.py` | R-09, R-10 | M | P2 |
| R-15 | Topics and recommendations jobs (section 9.8) | `services/topics.py`, `services/recommendations.py` | R-05, R-12 | L | P2 |
| R-16 | Compare endpoint with caveats and significance test | `api/v1/compare.py` | R-12 | M | P2 |
| R-17 | Reports: streaming CSV, PDF, storage, signed download | `services/reports.py`, `workers/tasks_reports.py` | R-12 | M | P2 |
| R-18 | Feedback and admin review queue | `services/feedback.py`, `api/v1/feedback.py` | R-13 | S | P2 |
| R-19 | Settings endpoints, model info, admin overview, model activation gate | `api/v1/settings.py`, `model.py`, `admin.py` | R-04, R-13 | M | P2 |
| R-20 | CI/CD workflows, compose, Terraform extension, observability, backups | `.github/workflows/*`, `docker-compose.yml`, `infra/*` | R-06 | L | P1 to P3 |
| R-21 | Security and load tests: cross-user matrix, rate limits, upload abuse, k6 | `backend/tests/security/*`, `perf/*` | R-13 | M | P3 |
| R-22 | Compliance items: retention job, account deletion, privacy policy inputs, API audit preparation | `services/retention.py`, `docs/compliance.md` | decision U-3 | M | P1 |

### 13.2 AI Studio prompts and their backend gates

| Phase | Prompt | Purpose | Gate: must be merged first |
| --- | --- | --- | --- |
| 1 | 1.1 | Frontend audit, read-only | none |
| 1 | 1.2 | Contract types, adapters, honest data mode | R-07 |
| 2 | 2.1 | Real API wiring, Overview with real data | R-11 |
| 2 | 2.2 | Add Videos with validation and job progress | R-10, R-11 |
| 2 | 2.3 | Try the Model on the real service | R-05, R-11 |
| 3 | 3.1 | My Videos management | R-11, R-12 |
| 3 | 3.2 | Video Detail | R-12 |
| 4 | 4.1 | Authentication and onboarding | R-13 |
| 4 | 4.2 | Comment Explorer and feedback | R-12, R-18 |
| 4 | 4.3 | CSV import | R-14 |
| 5 | 5.1 | Trends and video comparison | R-12, R-16 |
| 5 | 5.2 | Analysis history, topics, recommendations | R-10, R-15 |
| 5 | 5.3 | Reports | R-17 |
| 6 | 6.1 | Settings, model info, system health, admin | R-19 |
| 6 | 6.2 | Accessibility, security and production hardening | R-21 |

Phase 1 and the backend skeleton run in parallel. Phase 2 cannot start until a real analysis can complete end to end for at least one video.

## 14. Dependencies, risks and unresolved decisions

### 14.1 Dependencies

- A Google Cloud project with the YouTube Data API v3 enabled and a restricted API key (server only).
- Two human annotators plus an adjudicator for the gold set.
- A trained, versioned model artifact and a private bucket for artifacts and the gold set.
- A hosting account, domain and TLS.
- A way to move code between AI Studio and GitHub after each prompt (export or sync) so every prompt's diff can be reviewed.
- Legal or compliance review of YouTube API terms and the CC BY-SA data (decisions U-3 and U-13).

### 14.2 Technical risks

| ID | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| RK-1 | Verified accuracy lands below 85% | High | High | Gold set first; improvement track (section 9.6); never display 85% without evidence |
| RK-2 | YouTube API policy conflicts with stored history, derived metrics or aggregation | Medium | High | Decision U-3; consider an API Compliance Audit, which Google's guidance names as the route when a service's eligibility is unclear; build retention and deletion jobs early |
| RK-3 | Ensemble too slow or memory-hungry for the target host | Medium | High | Benchmark in R-05; options in section 9.4 |
| RK-4 | Khmer comments dominate the real audience, so most comments are unsupported | Medium | High | Show coverage on every summary; R4 recommendation; scope decision U-2 |
| RK-5 | Label provenance or dataset licensing undermines the model's claims | Medium | Medium | Gold set; legal review of CC BY-SA terms |
| RK-6 | AI Studio regenerates or restyles beyond scope | High | Medium | One prompt at a time, review each diff, snapshot before each prompt, explicit do-not-modify lists, tests as gates |
| RK-7 | Frontend and backend contracts drift | Medium | Medium | Generated types, CI drift check, contract tests |
| RK-8 | Very large videos (hundreds of thousands of comments) strain time and storage | Medium | Medium | Per-run comment cap (U-7), chunked scoring, partitioning later |
| RK-9 | Single-VM deployment is a single point of failure | Medium | Medium | Backups, restore drills, documented move to managed Postgres and Redis |
| RK-10 | Pickled model artifact is a code-execution vector | Low | High | Hash verification, read-only registry, no user-supplied artifacts |
| RK-11 | Stored commenter data creates privacy exposure | Medium | Medium | Do not store author names by default; deletion and retention jobs |

### 14.3 Unresolved decisions

| ID | Decision | Options | My recommendation |
| --- | --- | --- | --- |
| U-1 | What defines 'verified accuracy'? | LLM labels, mixed, human-adjudicated gold set | Human-adjudicated gold set from unseen videos (section 9.6) |
| U-2 | Khmer scope for v1 | English-only with explicit 'unsupported language' handling; or add a Khmer-capable model later | English-only v1, shown honestly, with Khmer as a separate model project |
| U-3 | Data access model | (A) API key, any public video; (B) Google OAuth proving channel ownership, creators analyze their own videos; (C) hybrid | B or C, pending compliance review: Google's guide restricts compiling or aggregating API data unless it is viewable only by the content owner, and bars offering derived metrics not available from the API, which a sentiment score arguably is |
| U-4 | Hosting target and budget | Existing AWS EC2 Terraform; other cloud; managed services | Start on the existing Terraform; size from the benchmark |
| U-5 | Sign-in methods | Email and password; Google sign-in | Email and password for v1; Google sign-in alongside U-3 option B |
| U-6 | Email verification and password reset | Needs an email provider | Required before public launch |
| U-7 | Limits | CSV 10 MB and 100,000 rows; 50,000 comments per run; 25 videos per batch | Adopt these defaults, adjust after the benchmark |
| U-8 | Store commenter names | Yes or no | No by default (setting exists) |
| U-9 | Topic naming | Keyword labels only; LLM-written names | Keyword labels for v1 |
| U-10 | PDF approach | reportlab (no system packages); HTML to PDF | reportlab |
| U-11 | UI languages | English only; English plus Khmer | English first; i18n scaffold in Phase 6 if you want Khmer UI |
| U-12 | Retention | Keep forever; refresh-or-delete cycle | Decide with U-3; build the job regardless |
| U-13 | CC BY-SA training data | Keep, replace, or obtain legal sign-off | Legal review before commercial release |
| U-14 | Secondary accuracy floor | None; minimum per-class recall of 0.60 | Adopt 0.60 |

---



---

# Appendix B — AI Studio master UI specification (reference only; do not execute frontend tasks)

# CREATOR INSIGHTS — MASTER UI IMPLEMENTATION PROMPT FOR GOOGLE AI STUDIO

## 1. Assignment and authority

Act as a Senior Frontend Engineer, Product Designer, UX Architect, TypeScript Engineer and Frontend QA Lead. You are implementing **the complete frontend application** for Creator Insights, a YouTube audience sentiment intelligence platform. This is an implementation assignment, not a request for a proposal, a redesign concept, or a list of future features.

Existing application: https://aistudio.google.com/apps/432222e2-3fa2-4d66-9ccb-368861109225
Python repository (reference for Codex's subsequent backend work): https://github.com/CPF-CADT/social-media-sentiment-analysis

Work inside the existing AI Studio React + TypeScript + Vite + Recharts application. Inspect the actual files first. The known starting point includes `src/api/client.ts`, `src/api/index.ts`, `src/api/mockData.ts`, `src/api/types.ts`, `src/components/AppLayout.tsx`, `SentimentBar.tsx`, `SentimentLabel.tsx`, `StateBlocks.tsx`, `VideoThumbnail.tsx`, and the Overview, My Videos, Video Detail, Add Videos and Try Model pages. Verify these paths and their current contents rather than assuming them. Preserve the current visual identity, layout, working components and behavior. Extend the same design system to the missing screens. Do not replace the application wholesale or switch frameworks.

### Single-run workflow — important override

The technical lead's original blueprint assumed a backend-first workflow. **The product owner has changed the delivery order:** AI Studio builds the entire UI first; Codex subsequently implements the real FastAPI, PostgreSQL, Redis/RQ and Python inference services. This master prompt is self-contained and consolidates the blueprint's phases into a single assignment. The detailed specifications appended below are mandatory requirements, but their old instructions to wait for backend gates, run only one prompt at a time, stop after an audit, paste types later, or verify against an already-running real server are superseded by this section. Do not wait for a backend or ask for a new prompt between phases. Perform the audit first, then implement phases in logical dependency order, verify each increment and continue. A phase's “must not modify” constraints protect existing features outside that phase, not features explicitly extended by a later phase. Keep one coherent codebase. If execution limits prevent completion, leave the build working and report exactly what remains; never claim unfinished work is done.

### Deliverable boundary

Build a complete, runnable, interactive **frontend with an explicit contract-compatible mock transport** and a separate real HTTP transport. All frontend screens, navigation, forms, data visualizations, filters, pagination, dialogs, loading states, error states, confirmations and state transitions must work in the preview. This does not mean that real inference, YouTube collection, authentication, storage or report generation has been implemented. Do not build a second backend, add Firebase/Supabase, create a Node server, call Gemini or YouTube from the browser, or fabricate a trained ML model. Do not request any API keys. Codex owns database migrations, real authorization, APIs, workers, model artifacts, inference, storage, CI/CD and cloud deployment.

## 2. Product and visual direction

The primary users are creators and marketing teams analyzing their authorized YouTube comments or imported CSV datasets. The product helps them submit content, monitor analysis jobs, understand audience sentiment and coverage, explore the evidence, compare content and export reports. V1 model scope is English only; Khmer, other scripts and emoji-only inputs must be handled honestly. Romanized Khmer and mixed-language inputs are limitations. The target of 85% accuracy is not yet verified. The app must never suggest that a confidence score is accuracy, that a model artifact exists, or that a model has passed the evaluation gate unless the API explicitly provides the relevant verified facts.

Use the existing Creator Insights branding and style as the foundation. Make new pages feel like a polished professional analytics SaaS, not generic disconnected template pages. Preserve existing colors, typography, spacing and shared components unless an accessibility fix requires a small change. Use restrained surfaces, consistent cards, compact but readable tables, useful information hierarchy, aligned spacing, predictable interactions, and responsive layouts. Avoid ornamental gradients, excessive shadows, fake charts, giant headings, stock photos and unnecessary animations. Use icons consistently from the existing icon library; retain visible labels. On mobile use a collapsible navigation and filter drawers, responsive grids, chart/table overflow handling, and touch-friendly targets. Ensure dashboard cards, charts and tables communicate distinct information. Use negative/neutral/positive labels and icons as well as consistent sentiment colors. Do not use sentiment color as the only indicator.

### Route and navigation map

Keep existing route paths when they work, with redirects or aliases where necessary; document the final route map. Implement the following navigable pages and relevant deep links:

| Area | Target path | Purpose |
|---|---|---|
| Public | `/login`, `/register` | Sign in and account creation; demo sign-in only in explicit mock mode |
| Workspace | `/` or `/overview` | Overview with KPIs, trends, distribution, video performance and recent runs |
| Workspace | `/videos` | My Videos / datasets, filters, sort, archive, restore and reanalysis |
| Workspace | `/videos/:id` | Video or CSV dataset detail, selected analysis run, evidence, topics and recommendations |
| Workspace | `/videos/:id/comments` | Full Comment Explorer scoped to selected video/run |
| Workspace | Existing Add Videos path (e.g. `/add`) | Paste YouTube links and Import CSV tabs; active job progress |
| Intelligence | `/analytics` | Cross-video trends, date/granularity/coverage controls |
| Intelligence | `/compare?runs=a,b` | Comparison of 2–4 completed runs |
| Intelligence | `/history` | Analysis History, job events and actions |
| Intelligence | `/reports` | Report creation entry points and downloadable report history |
| Tools | Existing Try the Model path | Single and batch inference playground |
| Tools | `/model` | Model version, evaluation provenance, metrics, limitations and service health |
| Account | `/settings` | Preferences, profile, account deletion UI |
| Administration | `/admin` and subroutes/tabs | Overview, Runs, Users, Feedback, Models; role-restricted |
| System | 403, 404, offline/error states | Recovery, permission and navigation handling |

Provide an intuitive sidebar grouping the main workspace, intelligence, tools and account sections. Do not add redundant standalone pages for features that belong in the Video Detail or Add Videos flow. Keep breadcrumbs/return links for detail pages, direct route access, meaningful titles and user menu. Onboarding is a skippable first-run sequence. Admin navigation is visible only in admin sessions. Do not invent a billing system or integrate additional social media networks.

## 3. Implementation architecture and transport rules

- Audit current structure, dependencies, router, API clients, types, mock fallbacks, hardcoded values, theme, responsive behavior and available tests. Write `docs/FRONTEND_AUDIT.md` and record baseline commands. Then continue implementing; the audit is not the final deliverable.
- Preserve existing router and component conventions where reasonable. Use TypeScript strict typing, reusable shared components, one client abstraction and one source of state for each flow. Reuse existing state management or add a lightweight query/cache layer only if needed. No duplicated mock/live page implementations. No `any` to silence contract mismatches.
- Create or update `src/api/types.ts` with the provisional contract below and the addenda. Keep backend field names intact. Where Part C extends a core type, implement that extension explicitly and record it in `docs/API_CONTRACT_NOTES.md`. Keep UI view models and presentation formatting in `adapters.ts` and `format.ts`, not in contract types. Mark the frontend contract as **provisional until Codex generates `contracts/api-types.ts` from FastAPI OpenAPI**. Do not claim OpenAPI generation has occurred. Keep additional response schemas/types in clearly named files. If response details are genuinely unspecified, document the provisional shape in the notes and do not silently invent new production endpoints.
- Use a shared typed transport/client with `VITE_API_BASE_URL` (default `/api/v1`; normalize slashes and avoid duplicate `/api/v1`) and explicit `VITE_DATA_MODE=api|mock`. Default to `api` if unset. AI Studio preview must explicitly configure mock mode; `.env.example` defaults to API mode. Migrate the old `VITE_USE_MOCK` flag to this single switch and remove ambiguous fallbacks. Never switch modes automatically when a request fails. In API mode, use actual HTTP endpoints and typed error envelopes; when unavailable display an error with Retry. In mock mode, dynamically load a dedicated typed mock transport using the exact same public client methods. Pages never branch to unrelated fake data or call mock functions directly.
- Every mock screen, auth flow, admin area, chart and report must show the persistent banner **“Demo data — not real analysis results”**. Demo reports and their files must be clearly marked. Mock mode never contacts production APIs. An API response with `X-Data-Mode: demo` or a demo health response must also show the banner. Production builds must exclude the local mock module and refuse a mock-mode production configuration. Provide a documented development preview command and a mock-free API-mode build command; do not break AI Studio's explicit preview build if it uses a separate preview configuration. Never label local demo data as live or verified. Do not create a hidden automatic demo login in API mode.
- Mock transport: use a deterministic, internally consistent fictional dataset, clearly identified as illustrative. Use stable IDs, ISO timestamps, several completed videos/CSV datasets, multiple historical runs, realistic comment rows, mixed sentiment counts, null values, unsupported-language and unscorable examples, low confidence, evidence-linked topics, recommendations, report records and admin queues. Derive fixture aggregates from the fixture records or validate their consistency. Use fixed testable scenarios, not randomly generated or keyword-based predictions. For Try the Model, return only explicitly labeled illustrative responses from a deterministic fixture scenario; do not pretend the mock has analyzed arbitrary text. Provide visible dev-only scenario controls or a documented mock testing harness for empty, loading, network error, quota paused, failed, warnings, no model, unauthorized, unverified model and successful states. Mock actions (add, validate, progress, retry, cancel, archive/restore, import, settings, feedback, report creation, demo session/role) change demo state through the mock transport. Use in-memory state or clearly namespaced non-sensitive demo state to survive reload where required; never store any real password, access token or refresh token. Demo downloads use labeled fixture files or a genuine demo export from fixture records via mock transport; the real report path must use the server-provided signed URL. No dead controls or toasts that claim real success. Mock persistence is not real backend persistence.
- Keep API mode auth as real login/register/refresh/logout HTTP flows; access token in memory only, server-issued httpOnly refresh cookie, single-flight refresh, session recovery, CSRF header as specified by Codex, exact-origin handling, route guards and logout cache cleanup. Demo sessions are distinct and cannot bypass API auth. Frontend role checks are for usability only; actual authorization is backend-owned.
- All data views implement loading skeletons, empty states with actionable next steps, error messages with retry and request IDs when supplied, and success. Handle partial section failures, unknown/null values, unauthorized/forbidden resources, validation errors, rate limits with Retry-After, model unavailable, timeout, offline and server-unreachable states. Do not show zero as a substitute for missing results. Use AbortController or equivalent for stale requests; cancel timers on unmount; pause polling when the page is hidden; stop terminal polling. Preserve user input on failures. Add idempotency keys to specified writes and reuse them on retry of the same action.
- Render data as text (including hostile comments). No HTML injection, eval, client-side secrets, public API keys, insecure token storage or browser calls to YouTube/Gemini. Build safe YouTube URLs from canonical IDs; never pretend arbitrary user input is trusted. CSV parsing/validation and actual deduplication belong to the backend; local demo equivalents are simulation only. Neutralize formula-leading cells in client-generated playground CSV, including `=`, `+`, `-`, `@`, tab and carriage return. Respect source data and privacy limitations.

## 4. Business rules that apply across every screen

1. Sentiment has exactly `negative`, `neutral`, `positive` for scored inputs. Display readable capitalized labels through an adapter. Non-scored outcomes carry a null label/confidence; unsupported language, empty-after-cleaning and inference error are not neutral. Show coverage and actual denominators. Counts are authoritative; fractions are 0–1 or null. Display rounded distribution percentages using largest-remainder rounding so a complete scored distribution sums to 100. No value is invented to fill a missing chart.
2. All analytics must come from the contract, not client-side ML or guessed business recommendations. Show percentage-point deltas only if supplied or explicitly permitted comparison subtraction. Small samples, missing timestamps, coverage limitations and incompatible model versions must be visible. Do not rank in-progress runs as if completed. Display the last completed summary and mark it previous if a newer run is active.
3. Every saved prediction references its run and model version. Selected historical runs remain immutable; reanalysis creates a new run. Feedback is a separate suggested label and status; never rewrite an original prediction or historical metric. Playground is not saved by default. Model information must render actual provenance and evaluation data and state the 85% target is unverified until the backend confirms it.
4. Only server validation decides URL validity, availability, duplicates, import validation and final run results. Local parsing can improve usability, not decide authoritative outcomes. Each input gets its own validation/submission result. Provisional limits: 25 URLs per batch, 50,000 comments per run (backend policy), CSV 10 MB/100,000 rows, synchronous batch 100 comments, 5,000 characters per text, asynchronous batch up to 5,000 if supported. Do not add a request field not declared in the contract just to expose a limit control.
5. Show real job lifecycle: queued, collecting, analyzing, aggregating, completed, completed_with_warnings, failed, paused_quota, cancelled. Quota pause shows server resume time in user's timezone; unknown progress is indeterminate. Cancellation and retry are confirmed server actions, not simulated success in API mode. Archive is per-user and reversible; hard deletion is not implied. Account deletion must be confirmed by typing email.
6. YouTube data access, retention, derived metrics and owner-only authorization remain pending compliance decisions (blueprint U-3/U-12). UI may demonstrate these flows in mock mode; use authorization-aware wording ("Analyze YouTube comments you are authorized to process") rather than promising analysis of any public video. Do not enable an unapproved live access or collection mechanism. No commenter names by default; show only fields returned by the API. Do not claim legal clearance or production readiness. Email verification/reset and optional Google OAuth are pending backend contracts; if surfaced, show clearly unavailable/pending states rather than invented endpoint calls. English UI first; no fake Khmer model support.
7. A real model page must not use a fabricated 85% verification badge. The blueprint requires a human-adjudicated gold set from unseen videos, versioned evaluation and backend activation gate. Demo default is unverified. Admin override is only offered if the server/mock scenario explicitly allows it and requires a reason (20+ characters) and second confirmation. No browser-calculated model activation decisions.

## 5. Execute in internal milestones, not separate user prompts

1. Audit + contract/adapter layer + explicit mode switch + reusable shell, routes, states and fixture scenarios.
2. Core flows: Overview, Add Videos/job progress, Try the Model, My Videos, Video Detail. Connect all to transport; do not leave the previous frontend on a different legacy endpoint contract.
3. Auth/onboarding, Comment Explorer/feedback, CSV import. Integrate routes and shared progress/UI components.
4. Analytics, Compare, History, topics/recommendations, Reports; add links from relevant pages and preserve historical run selection.
5. Settings, Model & system health, Admin; all role/session behavior and confirmations.
6. Accessibility, error recovery, security hygiene, responsive testing, test coverage, production API-mode build and final handoff documentation.

The detailed phase specifications in section 8 below define the functionality, edge cases and test requirements for each milestone. Follow them all. For tests referring to backend behavior, use contract-compatible mock/MSW scenarios now and write real-stack Playwright specs for Codex to run later. Do not skip a UI module because the backend is absent. Any missing endpoint shape is an explicit provisional contract note, not a reason to invent a service or leave an unlabeled dead button. Do not copy the old mock backend's literal data into API-mode pages.

## 6. Quality gates and final Codex handoff

Use existing package manager and scripts; add missing scripts and focused dependencies only when necessary. Run lint, TypeScript type-check, Vitest/React Testing Library and build. Add MSW tests (or equivalent explicit mocked transport tests) for request/response contracts and component states. Add Playwright E2E specs for sign-in/onboarding, URL validation/submission/progress, video detail/run selection, comment filters/feedback, CSV mapping/commit, comparison, reports, settings and admin permissions; test demo scenarios now and document real-stack execution for Codex. Add accessibility checks using axe where available; semantic headings, landmarks, keyboard controls, accessible charts with table equivalents, focus trapping/return, reduced motion, contrast and aria-live status. Test narrow/mobile, tablet and desktop layouts. Keep warnings/failures visible in the final report; do not claim tests passed unless executed successfully.

Acceptance for this assignment: the AI Studio preview launches; every listed route can be reached; complete demo workflows work using contract-shaped mock data; all state-changing controls are wired; empty/error/partial/permission scenarios are meaningful; the API-mode client compiles and displays an honest unavailable state if the backend is absent; the API-mode production build contains no local mock transport or secrets; existing working UI is not regressed. Live inference, actual YouTube data, real sessions, persistence, signed reports, verified accuracy and production security must be tested by Codex against the real backend before release.

Create these handoff deliverables inside the project:

- `README.md`: actual setup/run commands, preview/mock mode, API mode, build and tests, env variables, route map, export/sync instructions.
- `docs/FRONTEND_AUDIT.md`: initial findings and baseline checks.
- `docs/API_CONTRACT_NOTES.md`: endpoint inventory, method/path/request/query/response types, error handling, Part C extensions, provisional assumptions and unresolved contract gaps; map client methods to pages. Note that backend-generated types will replace the provisional types. Where original detailed prompts conflict, record the resolution. Include the missing async playground contract shape as a pending decision if needed; never claim that API exists.
- `docs/FRONTEND_HANDOFF.md`: architecture, actual folder tree, each route/feature, shared components, mock fixtures/scenarios, environment configuration, auth/role logic, polling/idempotency behavior, known limitations and exact verification results. Explicitly list each required Codex backend endpoint/service and which frontend client method consumes it. State what remains server-owned: auth, data ownership, YouTube compliance, Postgres/migrations, Redis/RQ, collector, inference artifact/version/evaluation, reports/storage, admin activation, tests and deployment. Include actual outstanding TODOs, not a vague statement that the backend is pending.
- `docs/ACCEPTANCE_MATRIX.md`: map every detailed phase requirement to Implemented (demo verified), Implemented (not tested), Blocked by backend, or Not implemented; include evidence/test names and known gaps. Do not mark real backend tests as passed.
- Keep `src/api/*` transport-independent and exportable; ensure project can be exported to the GitHub repo's `frontend/` directory without AI Studio-specific hidden dependencies. Do not edit the Python repository from AI Studio.

At completion, report files changed, features completed, tests/build results, preview instructions, backend-dependent limitations, unresolved decisions and the exact files Codex needs. **Implement the UI now, rather than returning only a plan.**

## 7. Canonical provisional API contract (from the technical lead blueprint)

The contract below and the Part C addenda are the frontend source of truth until Codex generates types from FastAPI. Apply the addenda to the base types (in particular nullable YouTube identity and `source` for CSV datasets); retain all other fields and conventions. The API prefix is `/api/v1` exactly once. Document unspecified response fields as provisional, and prefer null or unavailable states to invented live values. The original mock backend's `/api/*` contract is legacy and is not the target.

### Base API contract (`/api/v1`)

### 7.1 Conventions

- JSON over HTTPS. Timestamps ISO 8601 UTC. IDs are UUID strings except comments and predictions (integers).
- Sentiment values are lowercase: `negative`, `neutral`, `positive`. The adapter converts to the capitalized labels the current UI shows.
- **Counts plus fractions, never pre-rounded percentages.** `shares` are fractions 0 to 1 computed over scored comments, or `null` when nothing is scored. The UI rounds for display with largest-remainder so labels sum to 100.
- Unknown is `null`, never `0` and never a placeholder.
- Cursor pagination: `?limit=50&cursor=...` returns `{ items, next_cursor, total? }`; `total` only with `include_total=true`.
- Headers: `X-Request-ID` on every response; `X-Data-Mode: production | demo`; `Idempotency-Key` on POST /videos, /imports/{id}/commit, /reports, /videos/{id}/runs.
- Auth: `Authorization: Bearer <access token>`; refresh via httpOnly cookie.

```ts
type Sentiment = 'negative' | 'neutral' | 'positive';
type RunStatus = 'queued' | 'collecting' | 'analyzing' | 'aggregating' | 'completed'
  | 'completed_with_warnings' | 'failed' | 'paused_quota' | 'cancelled';

interface ApiError { error: { code: string; message: string; details?: Record<string, unknown>; request_id: string } }
interface Page<T> { items: T[]; next_cursor: string | null; total?: number }

interface SentimentSummary {
  scored: number;
  counts: { negative: number; neutral: number; positive: number; unscorable: number; unsupported_language: number };
  shares: { negative: number | null; neutral: number | null; positive: number | null };
  mean_confidence: number | null;
  low_confidence_count: number;
  confidence_threshold: number;
}
interface Progress { collected: number; reported_total: number | null; scored: number; percent: number | null }
interface RunBrief {
  id: string; video_id: string; status: RunStatus; stage: string | null; kind: string;
  progress: Progress; model_version: string | null;
  requested_at: string; started_at: string | null; finished_at: string | null;
  error_code: string | null; resume_after: string | null;
}
interface VideoSummary {
  id: string; youtube_video_id: string; url: string; title: string | null;
  channel_title: string | null; thumbnail_url: string | null; published_at: string | null;
  comments_collected: number; archived: boolean; added_at: string;
  latest_run: RunBrief | null;
  summary: SentimentSummary | null;   // latest COMPLETED run only
}
interface PredictionResult {
  status: 'scored' | 'unscorable_empty' | 'unsupported_language' | 'error';
  label: Sentiment | null; confidence: number | null;
  probabilities: Record<Sentiment, number> | null; low_confidence: boolean;
}
interface CommentItem {
  id: number; youtube_comment_id: string | null; text: string; author_display_name: string | null;
  published_at: string | null; like_count: number | null; reply_count: number | null;
  is_reply: boolean; language: string | null; text_repeat_count: number;
  prediction: (PredictionResult & { id: number; model_version: string }) | null;
  feedback: { status: 'pending' | 'accepted' | 'rejected'; suggested_label: Sentiment } | null;
}
interface TrendPoint { bucket_start: string; scored: number; counts: Record<Sentiment, number>; shares: Record<Sentiment, number | null> }
interface TrendResponse { run_id: string; granularity: 'day' | 'week' | 'month'; basis: 'comment_published_at';
  points: TrendPoint[]; coverage: { with_timestamp: number; total: number } }
interface Topic { id: string; label: string; keywords: string[]; size: number; share_of_scored: number;
  sentiment_counts: Record<Sentiment, number>; evidence_comment_ids: number[] }
interface Recommendation { id: string; rule_id: string; severity: 'info' | 'attention' | 'action'; text: string;
  evidence: { metrics: Record<string, number>; topic_ids: string[]; comment_ids: number[] } }
interface Caveat { code: 'DIFFERENT_MODEL_VERSION' | 'SMALL_SAMPLE' | 'DIFFERENT_DATE_RANGE' | 'LOW_COVERAGE'; message: string }
```

### 7.2 Endpoints

| Group | Method and path | Purpose, request, response |
| --- | --- | --- |
| Auth | POST `/auth/register` | `{ email, password, display_name }` returns `{ user, access_token }` and sets the refresh cookie |
|  | POST `/auth/login`, `/auth/refresh`, `/auth/logout` | login returns `{ user, access_token }`; refresh rotates; logout revokes the family |
|  | GET `/me`, PATCH `/me` | profile; `onboarding_completed` flag |
| Settings | GET, PATCH `/me/settings` | `{ include_neutral, default_date_range, confidence_threshold, exclude_repeated_text, timezone }` |
| Dashboard | GET `/dashboard?range=30d` | `{ videos_analyzed, comments_analyzed, summary: SentimentSummary or null, change: { metric, delta_points: number or null, window }, trend: TrendResponse-shaped across videos, top_videos: VideoSummary[], recent_runs: RunBrief[] }`; `change.delta_points` is `null` unless two comparable windows exist |
| Videos | POST `/videos/validate` | `{ urls: string[] }` returns per-URL `{ input, canonical_video_id, status: valid / invalid_format / duplicate_in_request / already_added / unavailable / comments_disabled, title, thumbnail_url }` |
|  | POST `/videos` | `{ urls: string[], analyze: boolean }` returns 202 `{ results: [{ input, outcome: queued / already_added / rejected, video_id, run_id, reason_code }] }` |
|  | GET `/videos?q=&status=&sort=&archived=` | `Page<VideoSummary>` |
|  | GET `/videos/{id}` | `VideoSummary` plus `runs: RunBrief[]` |
|  | DELETE `/videos/{id}` | archives for this user (soft); runs and history retained |
|  | POST `/videos/{id}/runs` | `{ mode: incremental / full / rescore_with_active_model }` returns 202 `RunBrief` |
| Comments | GET `/videos/{id}/comments` | filters: `run_id, sentiment[], min_confidence, max_confidence, q, published_from, published_to, min_likes, is_reply, language, has_feedback, status`; sort: `published_at, like_count, confidence`; returns `Page<CommentItem>` |
| Analytics | GET `/runs/{id}/summary` | `SentimentSummary` |
|  | GET `/runs/{id}/trend?granularity=` | `TrendResponse` |
|  | GET `/runs/{id}/topics`, POST `/runs/{id}/topics` | `{ status: not_generated / generating / ready / insufficient_data, topics: Topic[] }`; POST starts generation (202) |
|  | GET `/runs/{id}/recommendations` | `{ items: Recommendation[] }`, only rows with evidence |
| Compare | GET `/compare?run_ids=a,b,c` (2 to 4) | `{ items: [{ video, run_id, summary, trend, topics }], caveats: Caveat[] }` |
| Runs | GET `/runs?status=&video_id=` | `Page<RunBrief>` |
|  | GET `/runs/{id}`, GET `/runs/{id}/events` | detail; ordered timeline |
|  | POST `/runs/{id}/cancel`, POST `/runs/{id}/retry` | 202; cancel is cooperative |
| Imports | POST `/imports` (multipart: file, optional video\_id) | 201 `{ id, detected_columns, suggested_mapping, preview_rows, row_count, errors_preview }` |
|  | PATCH `/imports/{id}/mapping`, POST `/imports/{id}/commit` | commit returns 202 `RunBrief`; limits in section 14 |
| Playground | POST `/predict` | `{ text }` returns `{ prediction: PredictionResult, model_version }` |
|  | POST `/predict/batch` | `{ texts: string[] }` (max 100) returns `{ items: PredictionResult[], model_version }` |
|  | POST `/predict/jobs`, GET `/predict/jobs/{id}` | up to 5,000 texts; async; results paginated |
| Feedback | POST `/predictions/{id}/feedback` | `{ suggested_label, note? }` returns 201 |
|  | DELETE `/predictions/{id}/feedback` | withdraw own feedback |
| Reports | POST `/reports` | `{ kind, run_ids, filters }` returns 202 `Report` |
|  | GET `/reports`, GET `/reports/{id}`, GET `/reports/{id}/download` | status; short-lived signed download |
| Model | GET `/model` | active version, training date, evaluation provenance (`label_source`, n, accuracy with CI, whether the 85% target is verified), supported languages |
| Health | GET `/health` | public: `{ status, mode: production / demo, model_loaded, model_version }` |
|  | GET `/health/live`, `/health/ready` | process liveness; readiness checks DB, Redis, inference service |
| Admin | GET `/admin/overview` | queue depth, runs by status, failures 24h, YouTube quota used today (PT), inference latency |
|  | GET `/admin/runs`, POST `/admin/runs/{id}/requeue` | cross-user monitoring |
|  | GET `/admin/users`, PATCH `/admin/users/{id}` | disable, role change; audited |
|  | GET `/admin/feedback`, PATCH `/admin/feedback/{id}` | review queue |
|  | GET `/admin/models`, POST `/admin/models/{id}/activate` | blocked unless the evaluation gate passes (section 9); override needs a reason and is audited |

### 7.3 Error codes

`VALIDATION_ERROR` (422), `UNAUTHENTICATED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404, also returned for videos the user does not own), `CONFLICT` (409), `PAYLOAD_TOO_LARGE` (413), `RATE_LIMITED` (429 with Retry-After), `YOUTUBE_VIDEO_UNAVAILABLE`, `YOUTUBE_COMMENTS_DISABLED`, `YOUTUBE_QUOTA_EXHAUSTED`, `MODEL_UNAVAILABLE` (503), `INFERENCE_TIMEOUT` (504).


## C.1 Contract and schema addenda

| ID | Change | Needed by |
| --- | --- | --- |
| A-1 | `POST /videos/{id}/restore` (undo archive) | 3.1 |
| A-2 | `GET /runs` accepts a comma-separated `status` list and filters `kind`, `from`, `to` | 2.2, 3.1, 5.2 |
| A-3 | `GET /videos/{id}/comments` accepts `ids` (up to 20) and sort values `newest, oldest, likes, confidence_desc, confidence_asc`; `status` values `scored, unsupported_language, unscorable_empty` | 3.2, 4.2 |
| A-4 | `GET /videos` `sort` values `added_desc, comments_desc, positive_desc, positive_asc`; `status` values `all, completed, active, attention` | 3.1 |
| A-5 | `AuthUser` type and `DELETE /me` (starts account deletion) | 4.1, 6.1 |
| A-6 | \`VideoSummary.source: 'youtube' | 'csv\_dataset'` . Schema:  `videos.source` ,  `youtube\_video\_id`nullable with a partial unique index where source is`youtube` , plus a dataset  `title\` for CSV datasets |
| A-7 | `GET /analytics/trend?from=&to=&granularity=&video_ids=` using each video's latest completed run | 5.1 |
| A-8 | `GET /reports/{id}/download` returns `{ url, expires_at }`; `Report` type with `row_limit` and `truncated`; imports: `title` form field, mapping response with `valid_rows, invalid_rows, duplicate_rows, errors, warnings` | 4.3, 5.3 |
| A-9 | `GET /model` adds `target_verified`, `target_note`, `evaluation` object (shape in prompt 6.1) | 5.3, 6.1 |
| A-10 | `DEV_AUTO_USER` flag: seeded development user, refused when `APP_ENV=production` | Phase 2 |
| A-11 | `/predict` text max 5,000 characters; `/predict/batch` up to 100 texts of 5,000 characters each | 2.3 |
| A-12 | Prompt 3.2 steps 5 and 6 (topics, recommendations) need R-15. If R-15 is not merged, run 3.2 without them and add them through Part B of prompt 5.2. Prompt 5.2's gate is R-10 (R-15 for Part B only) | 3.2, 5.2 |


## 8. Detailed UI acceptance specifications — execute all of these within this single assignment

The following detailed specifications are retained from Claude's blueprint. They are requirements for the internal milestones, **not separate prompts to ask the user to run**. The master instructions above take precedence wherever original sequencing, dependency gates, audit-only restrictions, live API testing or type placeholders conflict. Run the audit as the first internal step, then continue with implementation. Use the explicit mock transport to simulate endpoint responses and verify UI behavior; implement matching real HTTP client methods. Do not omit Topics/Recommendations because R-15 is pending: implement their complete UI in mock mode and mark the real backend dependency. The audit-only git diff requirement applies to the audit step, not the entire deliverable. Where a specification says not to modify a page, preserve it outside that milestone's intended scope. The later phase may extend it. For server-only rules, implement the corresponding UI states and document the backend enforcement dependency rather than claiming it is enforced.

## Phase 1: Frontend audit, architecture alignment and API contracts

### Prompt 1.1: Frontend audit (read-only)

```
OBJECTIVE
Produce docs/FRONTEND_AUDIT.md describing the current app exactly as it is. Change no source file.

RELEVANT EXISTING FILES (locate each by searching; report the real paths)
App entry and router; the five page components; shared components (cards, pills, tables, charts, layout, nav); the API client and its types; the mock data module and whatever switches mock mode; style tokens; package.json scripts; any existing tests; environment handling.

FUNCTIONAL REQUIREMENTS
The audit must contain:
1. File tree with a one-line purpose per file.
2. Per page: the data it reads (client method, type, fields used), components used, and which of the four states (loading, empty, error, success) exist.
3. The API client: how the base URL is set, every method with its path, how errors are handled, and every place that falls back to mock data (including inside catch or finally blocks).
4. How mock mode is chosen and where any demo label is rendered.
5. Every place that formats dates, parses status strings (for example 'Completed' or 'Processing'), computes or sums percentages, or displays strings such as 'Today, 09:42 AM' that came from data.
6. Every hard-coded value that looks like data (numbers, topics, comments, trend arrays, deltas), with file and line.
7. Existing TypeScript types for videos, dashboard, comments, predictions.
8. Accessibility observations (landmarks, labels, focus, color-only signals).
9. Violations of the Standing Rules, ranked by severity.

API DEPENDENCIES
None. Read only.

UI AND INTERACTION
None.

STATES
The audit reports which pages lack loading, empty or error states.

BUSINESS RULES
Do not run auto-formatters, auto-fixers or dependency upgrades. Do not fix anything you find.

ACCEPTANCE CRITERIA
- docs/FRONTEND_AUDIT.md exists and covers all five pages.
- Every hard-coded data location and every mock fallback is listed with file and line.
- git diff --stat shows only docs/FRONTEND_AUDIT.md added.

TESTING
Run the existing lint, type-check, test and build commands once and record the results as a baseline in the audit. Do not fix failures.

MUST NOT MODIFY
Everything. The only permitted change is adding docs/FRONTEND_AUDIT.md.
```

### Prompt 1.2: Contract types, adapters and honest data mode

```
OBJECTIVE
Add a thin API layer so the existing pages can run on the real contract without changing their look, and make mock data an explicit, labeled, development-only mode.

RELEVANT EXISTING FILES
The API client and its types, the mock data module and its switch, the app shell or layout (for the banner), the five page components (read only, except where a prop adapter is wired), docs/FRONTEND_AUDIT.md.

FUNCTIONAL REQUIREMENTS
1. Create src/api/types.ts containing exactly the contract TypeScript block pasted below. Do not edit it.
2. Create src/api/client.ts: one fetch wrapper that reads VITE_API_BASE_URL, sends JSON, attaches an Authorization header only if a token getter is registered (a stub for now), parses the ApiError envelope into a typed ApiRequestError (code, message, requestId, status), and never returns fake data.
3. Create src/api/adapters.ts converting contract objects into the props the existing components already consume, for example VideoSummary to the video card props, and RunBrief.status to the existing status pill. Extend the status pill to show the new states (Queued, Collecting, Analyzing, Aggregating, Completed, Completed with warnings, Paused for quota, Failed, Cancelled) without altering its current look for Completed and Processing.
4. Create src/api/format.ts: formatPercent(fraction), distributeRounded(shares) using largest-remainder so displayed shares sum to 100, formatRelativeTime(iso), formatNumber.
5. Create src/api/mode.ts: VITE_DATA_MODE defaults to 'api'. In 'api' mode the mock module is never imported. In 'mock' mode the mock module is loaded and a DemoBanner (existing banner style if one exists) is shown on every page with the text 'Demo data: not real analysis results'. Configure the production build to fail if VITE_DATA_MODE is 'mock'.
6. On startup in 'api' mode call GET /health. If it fails, show a full-page 'Cannot reach the server' state with retry; do not show demo data. If it returns mode 'demo', show the same banner (text: 'Server is in demo mode'). If it returns a null model_version or model_loaded false, show a non-blocking notice on Try the Model only.
7. Replace any component that displays a data-supplied display string (for example an 'analyzed' text) with formatRelativeTime on an ISO timestamp field, via the adapter.

API DEPENDENCIES
GET /api/v1/health returns { status, mode: 'production' | 'demo', model_loaded, model_version }.
All other endpoints are not called in this prompt.

CONTRACT TYPES
[Use the TypeScript block in section 7 of this master prompt, together with the required Part C extensions; no additional user input is needed.]

UI AND INTERACTION
Only new visible elements: DemoBanner, the server-unreachable page, and the extended status pill labels. Everything else looks identical in mock mode.

STATES
Server unreachable: full-page error with retry. Loading health: existing app skeleton. Demo: banner. Success: normal app.

BUSINESS RULES
- Counts are authoritative; percentages are always derived.
- Rounded displayed shares sum to 100.
- A null share renders as an em dash, not 0%.

ACCEPTANCE CRITERIA
- With VITE_DATA_MODE=api and the backend stopped, the app shows the server-unreachable page and no mock data.
- With VITE_DATA_MODE=mock every page renders as before plus the banner.
- A production build with VITE_DATA_MODE=mock fails with a clear message.
- Search shows the mock module imported only by the mock-mode loader and by tests.
- Adapter outputs satisfy the existing component prop types with no type assertions or any.

TESTING
Unit tests: distributeRounded (sums to 100 for many random inputs, handles nulls and zeros), formatRelativeTime, every status mapping, error envelope parsing. Component tests: DemoBanner presence in mock mode and absence in api mode; unreachable page on a failed health request (MSW). Run lint, type-check, tests and a production build.

MUST NOT MODIFY
Page layouts and markup, chart components, existing styling and tokens, routes, existing component props (adapters conform to them), and the mock data contents.
```

## Phase 2: Real backend integration, video submission and processing workflow

**Sequencing note (adapted):** Use an explicit demo session while developing core screens. Implement real API authentication for the final frontend. Do not rely on DEV_AUTO_USER or a live backend in AI Studio.

### Prompt 2.1: Overview on real data

```
OBJECTIVE
Make the Overview page read the real dashboard endpoint and remove every hard-coded number, delta, trend and insight.

RELEVANT EXISTING FILES
Overview page; KPI card component; sentiment distribution (donut) component; sentiment trend chart (Recharts); video list or preview component; src/api/client.ts, adapters.ts, format.ts, types.ts (from 1.2); docs/FRONTEND_AUDIT.md.

FUNCTIONAL REQUIREMENTS
1. Fetch GET /api/v1/dashboard?range=30d once on mount and on retry.
2. KPI cards: Videos analyzed = videos_analyzed; Comments analyzed = comments_analyzed; Positive sentiment = summary.shares.positive; Change = change.delta_points with sign, or an em dash with the tooltip 'Needs two comparable periods' when null. Label the period 'Last 30 days'.
3. Distribution chart from summary.counts (negative, neutral, positive) using distributeRounded for labels.
4. Trend chart from trend.points: one series per sentiment, y = shares (0 to 100%), x = bucket_start. Buckets with scored below 20 render with a dashed segment and a tooltip 'Small sample (n)'.
5. Coverage line under the distribution when summary.counts.unscorable + unsupported_language > 0: 'X of Y comments were not scored (unsupported language or no text).'
6. Video performance list from top_videos using the existing row component and adapters.
7. Quick insight panel: show only if top_videos has an entry with summary.scored >= 50. Text: 'Highest positive share: <title> (<n>% of <scored> scored comments).' Otherwise hide the panel. Remove the previous hard-coded sentence and advice.

API DEPENDENCIES
GET /api/v1/dashboard?range=30d -> { videos_analyzed, comments_analyzed, summary: SentimentSummary | null, change: { metric, delta_points: number | null, window }, trend: TrendResponse-shaped, top_videos: VideoSummary[], recent_runs: RunBrief[] }
The explicit frontend mock transport supplies the demo session. DEV_AUTO_USER is a backend-only option for Codex, never a frontend bypass.

UI AND INTERACTION
Same layout as today. Retry button in the error state. Chart tooltips show counts and the share.

STATES
Loading: skeleton cards and chart placeholders. Empty (videos_analyzed = 0 and no recent_runs): illustration-free message 'No analysis yet' with a button to Add Videos. In progress only (runs exist, summary null): 'Your first analysis is running' with the run list. Error: envelope message, request id, retry. Success: as above.

BUSINESS RULES
- Shares are over scored comments only. null means unknown, never zero.
- Never compute a change yourself; display the API value.
- Never display advice text that the API did not supply.

ACCEPTANCE CRITERIA
- Search finds no remaining literal 68.5, 21.0, 10.5, 8.2 or hard-coded trend arrays in Overview code.
- With an empty database the page shows the empty state, not zeros presented as results.
- Killing the API shows the error state; no mock data appears.
- Percent labels beside the donut sum to 100.

TESTING
MSW scenarios: empty, in-progress only, normal, change null, small-sample buckets, 500 error, network failure. Component tests assert text for each, and that rounded labels sum to 100.

MUST NOT MODIFY
Overview layout and styling, KPI card and chart component internals (only their props), navigation, and the other four pages.
```

### Prompt 2.2: Add Videos with validation and job progress

```
OBJECTIVE
Make Add Videos validate URLs against the server, submit them, and show live analysis progress with recovery and cancel.

RELEVANT EXISTING FILES
Add Videos page (textarea, valid-link counter, Start analysis button); status pill; progress or skeleton components; src/api/*.

FUNCTIONAL REQUIREMENTS
1. Keep the textarea. Parse one URL per line, trim, ignore blanks. Show 'N submitted, M valid' from the server results, not from a client-side substring test. Limit 25 URLs per submission with a clear message.
2. After 400 ms without typing, call POST /videos/validate with the lines. Render a result row per line: valid (thumbnail, title), invalid_format, duplicate_in_request, already_added (link to its detail page), unavailable, comments_disabled. Row text is plain language, status is also shown as text, not only color.
3. 'Start analysis' is enabled only when at least one row is valid. Clicking sends POST /videos { urls: validUrls, analyze: true } with an Idempotency-Key header (a UUID created when the user clicks, reused if the user retries the same submission).
4. On 202 show a progress list, one row per queued run, polling GET /runs/{id} every 3 s, backing off to 10 s after 2 minutes, stopping on terminal states, pausing while the tab is hidden. Show status, stage, a progress bar (collected out of reported_total when known, else an indeterminate bar with the collected count), scored count, and elapsed time.
5. paused_quota: show 'Paused: the daily YouTube limit was reached. It resumes automatically at <resume_after in the user local time>.' failed: show the mapped message below and a Retry button (POST /runs/{id}/retry). Cancel button on active runs (POST /runs/{id}/cancel) with a confirm.
6. Error code messages: YOUTUBE_VIDEO_UNAVAILABLE 'This video is private, deleted or unavailable.'; YOUTUBE_COMMENTS_DISABLED 'Comments are turned off on this video.'; MODEL_UNAVAILABLE 'The analysis service is not available. Try again shortly.'; RATE_LIMITED 'Too many requests. Try again in <Retry-After> seconds.'; any other code shows the server message and the request id.
7. On page load, fetch GET /runs?status=queued,collecting,analyzing,aggregating,paused_quota and show any active runs so progress survives a refresh.
8. When a run completes, show a 'View analysis' link to Video Detail and a 'Add more videos' reset.

API DEPENDENCIES
POST /api/v1/videos/validate { urls } -> { results: [{ input, canonical_video_id, status, title, thumbnail_url }] }
POST /api/v1/videos { urls, analyze } -> 202 { results: [{ input, outcome: 'queued' | 'already_added' | 'rejected', video_id, run_id, reason_code }] }
GET /api/v1/runs/{id} -> RunBrief; GET /api/v1/runs?status=... -> Page<RunBrief>
POST /api/v1/runs/{id}/cancel; POST /api/v1/runs/{id}/retry

UI AND INTERACTION
Keep the existing card, textarea and button. Result rows and progress rows reuse existing list-row and pill components. Announce status changes with aria-live=polite.

STATES
Loading: validating spinner inline. Empty: helper text and example URLs. Error: per-row problems stay in the row; a failed validate request shows a banner with retry and keeps the text. Success: progress list.

BUSINESS RULES
- Only the server decides validity and duplicates.
- Never show an invented title or thumbnail.
- Resubmitting an already added video must not create another run (server returns already_added).

ACCEPTANCE CRITERIA
- A mix of valid, malformed, duplicate and already-added URLs yields the correct row for each.
- Refreshing during an active run still shows its progress.
- A paused_quota run shows the resume time; a failed run shows the mapped message.
- Double-clicking Start analysis creates one run per video.
- Polling stops when runs finish and when the page unmounts.

TESTING
MSW: each validate status, 202 with mixed outcomes, run lifecycle from queued to completed, paused_quota, failed with each mapped code, 429 with Retry-After, cancel. Fake timers verify polling cadence, back-off and stop. Test that the Idempotency-Key is reused on retry.

MUST NOT MODIFY
The page's visual layout, other pages, the status pill's look for existing statuses, navigation, and anything in src/api/types.ts.
```

### Prompt 2.3: Try the Model on the real service

```
OBJECTIVE
Connect Try the Model to the real prediction endpoints, add a batch mode, and handle every non-scored outcome honestly.

RELEVANT EXISTING FILES
Try the Model page and its input and result components; confidence or probability display components; src/api/*.

FUNCTIONAL REQUIREMENTS
1. Single mode (default): textarea with a live character counter and a soft limit of 5,000 characters. 'Analyze' calls POST /predict { text }.
2. Result card: label with icon and text, 'Model confidence' as a percentage, three probability bars (negative, neutral, positive) with numbers, a 'Low confidence' badge when low_confidence is true, and the model version. Footer text: 'Not saved. Playground results are not stored in your analyses.'
3. status handling: unscorable_empty shows 'There is no text to analyze after removing links, emojis and timestamps.'; unsupported_language shows 'This text appears to use a script the model does not support (for example Khmer). No sentiment is given.'; error shows 'This text could not be scored.' None of these shows a label or confidence.
4. Batch mode (tab): textarea with one comment per line, up to 100 lines, a count, POST /predict/batch { texts }. Results table with columns Text (truncated, expandable), Label, Confidence, Status. Summary above the table with counts per outcome. Button to download results as CSV generated in the browser; cells beginning with =, +, - or @ are prefixed with a single quote.
5. 429 shows a countdown from Retry-After and re-enables the button when it ends. 503 MODEL_UNAVAILABLE shows the service-unavailable message with retry. 413 or 422 shows the server message.
6. Remove any local or heuristic prediction logic that may exist in the page; only the API produces labels.

API DEPENDENCIES
POST /api/v1/predict { text } -> { prediction: PredictionResult, model_version }
POST /api/v1/predict/batch { texts } -> { items: PredictionResult[], model_version }
GET /api/v1/health for model_loaded and model_version display.

UI AND INTERACTION
Keep the current page layout and input styling; the tab control reuses the existing tab or segmented component if one exists. Keyboard: Ctrl or Cmd+Enter submits.

STATES
Loading: button spinner and disabled input. Empty: example sentences the user can click to fill (plain English examples, labelled 'Examples', not presented as results). Error: as above. Success: result card or table.

BUSINESS RULES
- A label is displayed only when status is scored.
- Confidence is labelled 'Model confidence' and never described as accuracy.
- Probabilities shown exactly as returned, not renormalized.

ACCEPTANCE CRITERIA
- Emoji-only input, Khmer input and blank input each show the correct non-scored message and no label.
- Batch of 101 lines is blocked client-side with a message.
- CSV download neutralizes formula-leading cells.
- No prediction logic remains in the page code.

TESTING
MSW: scored, low confidence, each non-scored status, 429, 503, 413. Tests for CSV neutralization, line counting, countdown, and keyboard submit.

MUST NOT MODIFY
Other pages, shared chart components, the design tokens, and the API types.
```

## Phase 3: Dashboard, video management and video detail improvements

### Prompt 3.1: My Videos management

```
OBJECTIVE
Turn My Videos into a real, paginated management page with filtering, sorting, live progress, reanalysis and archive.

RELEVANT EXISTING FILES
My Videos page; video row or card component; search input; filter select; status pill; dialog or modal components; src/api/*.

FUNCTIONAL REQUIREMENTS
1. GET /videos with q (debounced 300 ms), status filter (All, Completed, In progress, Needs attention = failed or paused, Archived), sort (Recently added, Most comments, Highest positive, Lowest positive), limit 25, and a 'Load more' button using next_cursor. Show 'Showing N of total' when total is requested.
2. Row: thumbnail (neutral placeholder when null), title, channel, comments collected, positive share and negative share (em dash when unknown), status pill, last analyzed (relative time from latest_run.finished_at), actions.
3. If the latest run is active, show progress inline and poll GET /runs?status=active every 5 s while any row is active. If a previous completed summary exists, show it labelled 'Previous analysis'; never show numbers from the unfinished run.
4. Actions: View (to Video Detail); Reanalyze menu with three options: Refresh with new comments (incremental), Re-collect everything (full), Re-score with the current model. A confirm dialog states 'Previous results are kept in history.' Call POST /videos/{id}/runs { mode } with an Idempotency-Key. Archive with confirm calls DELETE /videos/{id}. In the Archived filter each row offers Restore (POST /videos/{id}/restore).
5. The filter and sort state is kept in the URL query string.

API DEPENDENCIES
GET /api/v1/videos?q=&status=&sort=&archived=&limit=&cursor=&include_total=true -> Page<VideoSummary>
POST /api/v1/videos/{id}/runs { mode: 'incremental' | 'full' | 'rescore_with_active_model' } -> 202 RunBrief
DELETE /api/v1/videos/{id}; POST /api/v1/videos/{id}/restore
GET /api/v1/runs?status=queued,collecting,analyzing,aggregating,paused_quota

UI AND INTERACTION
Keep the current row design and toolbar. The action menu is keyboard operable (arrow keys, Escape). Dialogs trap focus and return it on close.

STATES
Loading: row skeletons. Empty (no videos): message and button to Add Videos. Empty (filters match nothing): 'No videos match' with Clear filters. Error: banner with retry; list keeps previous items on a failed 'Load more'. Success: list.

BUSINESS RULES
- Only the latest completed run's summary is shown in the row.
- Reanalysis never deletes history.
- Archived videos are hidden by default and fully restorable.

ACCEPTANCE CRITERIA
- Search, filter and sort are reflected in the URL and survive reload.
- A running video shows live progress and 'Previous analysis' numbers when they exist, otherwise em dashes.
- Reanalyze and Archive each require confirmation and update the row without a full reload.
- Load more appends without duplicates.

TESTING
MSW with multi-page cursors, each filter, each reanalysis mode, archive then restore, failed action, active-run polling. Tests for URL state and for focus return after dialogs.

MUST NOT MODIFY
Row visual design, toolbar design, other pages, and the Add Videos flow.
```

### Prompt 3.2: Video Detail

```
OBJECTIVE
Make Video Detail show real sentiment results for a chosen analysis run, with trend, evidence-backed topics and recommendations, and honest handling of in-progress and failed runs.

RELEVANT EXISTING FILES
Video Detail page; distribution chart; trend chart; topic chip component; comment list item component; status pill; src/api/*; the reanalyze menu from My Videos (reuse it).

FUNCTIONAL REQUIREMENTS
1. Load GET /videos/{id}. A run selector lists completed runs (date, model version, scored count); default is latest. Selecting a run reloads all sections for that run_id and reflects it in the URL (?run=).
2. Header: title, channel, thumbnail, published date, link to the video on YouTube (opens in a new tab), 'Analyzed <relative time> with model <version>', 'X of Y comments scored' with a tooltip explaining unscored comments.
3. Distribution from GET /runs/{id}/summary (counts, shares, mean_confidence, low_confidence_count). Remove the static 'Healthy audience response' verdict; show factual text only, for example 'Positive 62%, Neutral 23%, Negative 15% of 1,850 scored comments.'
4. Trend from GET /runs/{id}/trend with a day, week or month control (default week). If coverage.with_timestamp < coverage.total, show 'Trend uses N of M comments that have a timestamp.' Buckets under 20 scored comments are dashed with a tooltip.
5. Topics from GET /runs/{id}/topics: not_generated shows a 'Generate topics' button (POST /runs/{id}/topics, then poll every 3 s); generating shows progress; insufficient_data shows 'Not enough comments to find reliable topics.'; ready shows chips with size and a small sentiment-mix bar. Clicking a chip opens a panel with its evidence comments, fetched with GET /videos/{id}/comments?ids=<up to 20 ids>&run_id=.
6. Recommendations from GET /runs/{id}/recommendations: render only what the API returns. Each has an expandable 'Why' showing its evidence metrics and linked comments. If the list is empty show nothing, not placeholder advice.
7. Example comments: three groups (positive, neutral, negative) via GET /videos/{id}/comments?run_id=&sentiment=<s>&sort=confidence_desc&limit=3, titled 'Highest-confidence examples. These are not a random sample.'
8. Active run: show a progress panel and, when an earlier completed run exists, show that run's results with a banner 'Showing the previous analysis while a new one runs.' Failed run: show the mapped error, request id and a Retry button (POST /runs/{id}/retry). paused_quota: show the resume time.
9. Do not render a link to Comment Explorer yet; it is added in prompt 4.2.

API DEPENDENCIES
GET /api/v1/videos/{id}; GET /api/v1/runs/{id}/summary; GET /api/v1/runs/{id}/trend?granularity=; GET and POST /api/v1/runs/{id}/topics; GET /api/v1/runs/{id}/recommendations; GET /api/v1/videos/{id}/comments (filters run_id, sentiment, sort, limit, ids).

UI AND INTERACTION
Keep the existing two-column layout and card styles. New sections reuse existing panel components. The run selector is a native select or the existing select component.

STATES
Each section has its own loading skeleton, empty text, and error with retry, so one failing request does not blank the page. Whole-page not found (404) shows 'This video was not found or is not in your account.'

BUSINESS RULES
- All numbers come from the selected run; historical runs are immutable.
- Topics and recommendations are shown only when the API supplies them with evidence.
- Never show a sentiment verdict the API did not produce.

ACCEPTANCE CRITERIA
- Switching runs changes every number consistently and updates the URL.
- Each topic chip opens real evidence comments.
- A video with no completed run shows the in-progress or failed panel, not zeros.
- No remaining hard-coded topics, sample comments or verdict strings.

TESTING
MSW: normal run, two runs with different numbers, in-progress with previous run, failed, paused_quota, topics in each status, empty recommendations, partial section failures, 404. Tests that switching runs refetches every section.

MUST NOT MODIFY
Page layout, chart components, the My Videos and Overview pages, and src/api/types.ts.
```

## Phase 4: Authentication, Comment Explorer and CSV import

### Prompt 4.1: Authentication and onboarding

```
OBJECTIVE
Add sign-in, account creation, session handling, route protection and a short first-run onboarding, without changing the look of existing pages.

RELEVANT EXISTING FILES
App shell, router, navigation, src/api/client.ts (token getter stub from 1.2), form input and button components, Add Videos page components (reused in onboarding).

FUNCTIONAL REQUIREMENTS
1. New routes /login and /register using existing input and button components and the existing card style. Fields: email, password (and display name on register). Password rule shown inline: at least 10 characters.
2. Session: the access token lives only in memory (a module-scoped store). On app start call POST /auth/refresh (the httpOnly cookie is sent with credentials: 'include' on /auth/* calls only) to restore the session while showing the app skeleton.
3. In client.ts, on a 401 run a single-flight refresh, retry the original request once, and if refresh fails clear the session and redirect to /login keeping the return path.
4. Route guard: every route except /login and /register requires a session. After login return to the saved path.
5. User menu in the header: display name, Sign out (POST /auth/logout, clear all cached query data, redirect). Sign-out in one tab signs out other tabs (BroadcastChannel).
6. Onboarding: when GET /me returns onboarding_completed = false, show a skippable three-step panel: (a) what the app does, with the plain statement 'Analyses cover public YouTube comments. The model understands English; other scripts are reported as unsupported, not guessed.'; (b) optional first video link using the Add Videos validation component; (c) done. Completing or skipping calls PATCH /me { onboarding_completed: true }.
7. Error messages: 401 on login 'Email or password is incorrect.' (never reveal which); 409 on register 'An account with this email already exists.'; 429 shows the Retry-After countdown; 422 field errors next to fields.

API DEPENDENCIES
POST /api/v1/auth/register { email, password, display_name } -> { user: AuthUser, access_token }
POST /api/v1/auth/login { email, password } -> { user, access_token }
POST /api/v1/auth/refresh -> { user, access_token } (cookie); POST /api/v1/auth/logout
GET /api/v1/me -> AuthUser; PATCH /api/v1/me { display_name?, onboarding_completed? }
interface AuthUser { id: string; email: string; display_name: string; role: 'user' | 'admin'; onboarding_completed: boolean }

UI AND INTERACTION
Forms have visible labels, autocomplete attributes (email, current-password, new-password), a show/hide password button, an error summary that receives focus on submit failure, and a disabled-while-submitting button.

STATES
Loading: submit spinner; session restore skeleton. Empty: n/a. Error: as listed. Success: redirect to the saved path or Overview.

BUSINESS RULES
- Never store tokens or passwords in localStorage, sessionStorage, cookies set from JavaScript, URLs or logs.
- Never reveal whether an email exists on login.
- Password reset is out of scope for this prompt.

ACCEPTANCE CRITERIA
- Reloading the page keeps the user signed in via refresh; closing all tabs and returning after the cookie expires shows /login.
- Direct navigation to a protected URL while signed out redirects to /login and returns after sign-in.
- Search shows no token in any browser storage API call.
- An expired access token triggers exactly one refresh for several parallel requests.

TESTING
MSW: login, register, refresh success and failure, 401 then refresh then retry, parallel 401s sharing one refresh, logout, onboarding flows, 409, 429. Tests that no storage API is called with a token.

MUST NOT MODIFY
Page content and layout, chart and list components, the status pill, and the rest of src/api/types.ts (add AuthUser in a new file src/api/auth-types.ts).
```

### Prompt 4.2: Comment Explorer and prediction feedback

```
OBJECTIVE
Add a Comment Explorer page to inspect individual comments and their predictions, filter them, and report wrong labels.

RELEVANT EXISTING FILES
Video Detail page (add a link), comment list item component, sentiment badge or pill, input, select, checkbox and dialog components, src/api/*.

FUNCTIONAL REQUIREMENTS
1. New route /videos/:id/comments. Add an 'Open in Comment Explorer' link on Video Detail (the link deferred from 3.2).
2. Filters: sentiment (multi-select), confidence range (two numeric inputs plus slider, 0 to 1), text search (debounced 400 ms), published date range, minimum likes, include replies (toggle: all or top-level only), outcome (scored, unsupported language, no text), has feedback, run selector (default latest completed run). Sort: newest, oldest, most liked, highest confidence, lowest confidence. Active filters appear as removable chips; 'Clear all' resets. All state is mirrored in the URL.
3. List: 50 per page with a 'Load more' button (next_cursor) and 'Showing N of total' (include_total=true). Stop accumulating at 1,000 rendered rows and show 'Refine your filters to see more.'
4. Each row: comment text rendered as plain text with search terms highlighted using text nodes (never HTML injection; do not auto-link URLs), sentiment label with icon and text, 'Model confidence' percent, 'Low confidence' badge when applicable, published date, likes, replies, a 'Posted N times' badge when text_repeat_count > 1, and an expandable area with the three probabilities and the model version.
5. Non-scored rows show their outcome ('Unsupported language', 'No text to analyze') instead of a label.
6. 'Report wrong label' opens a small dialog: choose the label you believe is correct (the two other labels), optional note up to 500 characters, submit with POST /predictions/{id}/feedback. The row then shows 'Feedback sent: pending' with a Withdraw action (DELETE). Accepted or rejected statuses show as returned.

API DEPENDENCIES
GET /api/v1/videos/{id}/comments?run_id=&sentiment=&min_confidence=&max_confidence=&q=&published_from=&published_to=&min_likes=&is_reply=&status=&has_feedback=&sort=&limit=&cursor=&include_total=true -> Page<CommentItem>
POST /api/v1/predictions/{id}/feedback { suggested_label, note? } -> 201
DELETE /api/v1/predictions/{id}/feedback
GET /api/v1/videos/{id} for the run list.

UI AND INTERACTION
Filter panel left on wide screens and in a collapsible drawer on narrow screens. All controls labelled; chips are buttons with accessible names ('Remove filter: negative').

STATES
Loading: row skeletons; filter changes keep the previous rows dimmed. Empty: 'No comments match these filters' with Clear all. Error: banner with retry and kept rows. Success: list.

BUSINESS RULES
- Comment text is untrusted: render as text only.
- Feedback never changes the displayed label; it is a suggestion for review.
- A user can have one feedback entry per prediction.

ACCEPTANCE CRITERIA
- Every filter combination is sent to the server; none is applied only client-side.
- Reloading restores filters from the URL.
- A comment containing HTML or script text displays literally.
- Submitting then withdrawing feedback updates the row without reload.

TESTING
MSW with cursor pages and each filter; tests for URL round trip, highlight safety with hostile strings, feedback submit and withdraw, non-scored rows, 1,000-row cap, keyboard use of the filter drawer.

MUST NOT MODIFY
Video Detail content other than adding the link, the shared comment item's existing styling (extend via props), and src/api/types.ts.
```

### Prompt 4.3: CSV import

```
OBJECTIVE
Add a guided CSV import so users can analyze comment exports, with validation, column mapping and clear error reporting.

RELEVANT EXISTING FILES
Add Videos page (add a second tab), tab or segmented component, file input or dropzone styles if any, progress list from 2.2 (reuse), Video Detail and My Videos rows (small source badge only), src/api/*.

FUNCTIONAL REQUIREMENTS
1. On Add Videos add a tab 'Import CSV' beside 'Paste links'. The existing 'Paste links' tab is unchanged.
2. Step 1 Upload: drag-and-drop plus a file button, .csv only, up to 10 MB with a clear message. Choose a destination: attach to an existing video (select populated from GET /videos) or create a dataset with a title. Upload with POST /imports (multipart).
3. Step 2 Map columns: show detected columns and the first 5 rows. Required target: text. Optional targets: comment_id, published_at, like_count. Pre-select the server's suggested_mapping. Save with PATCH /imports/{id}/mapping, which returns validation counts (valid_rows, invalid_rows, duplicate_rows) and up to 20 errors (row_number, code, message) plus warnings.
4. Step 3 Review: show counts, the error table, and plain explanations: rows without text are skipped; duplicates are detected by comment_id when present, otherwise by identical text, timestamp and author fields; limit 100,000 rows. Block commit when valid_rows is 0.
5. Step 4 Commit: POST /imports/{id}/commit with an Idempotency-Key; reuse the progress row from 2.2 for the returned run.
6. Imported datasets show a 'CSV import' badge (video.source = 'csv_dataset') in My Videos and Video Detail instead of a YouTube link.

API DEPENDENCIES
POST /api/v1/imports (multipart: file, video_id?, title?) -> 201 { id, detected_columns, suggested_mapping, preview_rows, row_count, errors_preview }
PATCH /api/v1/imports/{id}/mapping { text, comment_id?, published_at?, like_count? } -> { valid_rows, invalid_rows, duplicate_rows, errors, warnings }
POST /api/v1/imports/{id}/commit -> 202 RunBrief
VideoSummary.source: 'youtube' | 'csv_dataset'

UI AND INTERACTION
A four-step indicator with a back button at each step. Files are never read as HTML. Keyboard users can operate the dropzone through the file button.

STATES
Loading: upload progress and 'checking file'. Empty: instructions with a link to a downloadable sample CSV (static file with three obviously fake example rows labelled as a template). Error: file too large, not UTF-8 or unreadable, no text column, empty file, too many rows, each with its own message; server errors show the request id. Success: progress then link to the dataset.

BUSINESS RULES
- The server owns parsing and validation; the client only previews.
- No data from the file is shown as analysis results before the run completes.
- Imported data is never presented as YouTube data.

ACCEPTANCE CRITERIA
- A good file, a file with bad rows, a file with no text column, an empty file and an oversized file each lead to the correct screen.
- Back and forward between steps keeps the mapping.
- Double commit creates one run.

TESTING
MSW for every step and error; tests for mapping changes, commit idempotency, badge display, and keyboard flow.

MUST NOT MODIFY
The 'Paste links' tab behavior, other pages except the badge, and shared progress components' existing behavior.
```

## Phase 5: Advanced analytics, video comparison, analysis history and reporting

### Prompt 5.1: Audience analytics and video comparison

```
OBJECTIVE
Add an Analytics page for cross-video trends and a Compare page for 2 to 4 videos, using only API-computed results.

RELEVANT EXISTING FILES
Navigation; Overview trend and distribution chart components (reuse); video select or list components; src/api/*.

FUNCTIONAL REQUIREMENTS
1. Analytics (/analytics): range control (7 days, 30 days, 90 days, all time, default from settings when available), granularity (day, week, month), optional video multi-select. Chart: share of positive, neutral and negative over time from GET /analytics/trend, with a note when buckets have fewer than 20 scored comments and the coverage line from the response. Table below with the buckets' counts for accessibility.
2. Compare (/compare?runs=a,b): picker of 2 to 4 completed videos (search, GET /videos?status=completed), default run is each video's latest completed run, with an advanced run selector per video.
3. Results from GET /compare?run_ids=: side-by-side cards (scored count, counts, shares, mean confidence), a 100% stacked bar per video, an overlaid line chart of positive share over time (calendar dates), and topics side by side when ready.
4. Show every item in caveats as a banner: DIFFERENT_MODEL_VERSION ('These analyses used different model versions, so differences may partly reflect the model.' with a button to re-score the older one using the reanalyze flow), SMALL_SAMPLE, DIFFERENT_DATE_RANGE, LOW_COVERAGE.
5. Difference row: 'Positive share difference (points)' = shareA minus shareB from the API shares, shown only when both are non-null and both have at least 30 scored comments, labelled 'Not tested for statistical significance' unless a recommendation with rule R5 is returned for the run, in which case show it with its evidence.

API DEPENDENCIES
GET /api/v1/analytics/trend?from=&to=&granularity=&video_ids= -> TrendResponse-shaped plus coverage and per-video series
GET /api/v1/compare?run_ids= -> { items: [{ video, run_id, summary, trend, topics }], caveats: Caveat[] }
GET /api/v1/videos?status=completed; GET /api/v1/runs/{id}/recommendations

UI AND INTERACTION
Reuse the existing chart look. Series differ by line style and marker, not color alone. Charts have a data table alternative toggle.

STATES
Loading, empty ('Add and analyze at least two videos to compare them.'), error with retry, success. A video that is still processing is not selectable and says why.

BUSINESS RULES
- No statistics beyond a subtraction are computed in the browser.
- Caveats always display; they cannot be dismissed permanently.
- Compare never mixes runs silently: each card names its run date and model version.

ACCEPTANCE CRITERIA
- Selecting 5 videos is prevented with a message.
- Different model versions trigger the caveat banner.
- The difference row hides when either side has fewer than 30 scored comments.
- Charts and the table alternative show identical numbers.

TESTING
MSW with 2, 3 and 4 items, each caveat, null shares, tiny samples, and the R5 recommendation; tests for the difference rule and chart-table parity.

MUST NOT MODIFY
Overview and Video Detail pages, existing chart components' internals, and src/api/types.ts.
```

### Prompt 5.2: Analysis history and job tracking

```
OBJECTIVE
Add an Analysis History page showing every run with its timeline, and let users retry, cancel and compare runs.

RELEVANT EXISTING FILES
Navigation; table or list and pill components; progress components from 2.2; src/api/*.

FUNCTIONAL REQUIREMENTS
1. Route /history: table from GET /runs with filters (status, video, kind, date range) and cursor 'Load more'. Columns: video, type (Initial, Incremental, Full, Re-score, Import), status, model version, comments scored over collected, duration, requested time.
2. Active rows poll every 5 s. A model-version change between consecutive runs of the same video is marked with a small note 'Model changed'.
3. Expand a row to see the timeline from GET /runs/{id}/events: time, stage, level, code, message; a 'Copy details' button copies run id, status, error code and request ids for support.
4. Actions: Cancel (active, with confirm), Retry (failed or paused, with confirm), View results (completed), Compare with previous run of this video (opens /compare with both run ids).
5. PART B, only if prompt 3.2 was run without its steps 5 and 6: add the Topics and Recommendations sections to Video Detail exactly as specified in 3.2 steps 5 and 6.

API DEPENDENCIES
GET /api/v1/runs?status=&video_id=&kind=&from=&to=&limit=&cursor= -> Page<RunBrief>
GET /api/v1/runs/{id}/events -> { items: [{ ts, level, stage, code, message }] }
POST /api/v1/runs/{id}/cancel; POST /api/v1/runs/{id}/retry

UI AND INTERACTION
Keyboard operable expandable rows (button with aria-expanded). Timeline is a semantic list. Status is text plus icon.

STATES
Loading, empty ('No analyses yet'), error with retry, success. Events panel has its own states.

BUSINESS RULES
- History is read-only except cancel and retry.
- Messages come from the API or the mapped error table in 2.2; no invented explanations.

ACCEPTANCE CRITERIA
- A failed run shows its code, mapped message and a working Retry.
- Cancelling an active run updates its row within one polling cycle.
- Comparing with a previous run opens Compare with both runs preselected.

TESTING
MSW for each status, events with warnings, cancel and retry success and failure, polling start and stop. Tests for 'Model changed' marking and clipboard content.

MUST NOT MODIFY
Add Videos behavior, existing pages other than the optional Part B, and shared pill internals.
```

### Prompt 5.3: CSV and PDF reports

```
OBJECTIVE
Let users generate and download CSV and PDF reports from the server and see their status.

RELEVANT EXISTING FILES
Video Detail, Comment Explorer and Compare pages (add a Report button), dialog and list components, progress components, src/api/*.

FUNCTIONAL REQUIREMENTS
1. A 'Create report' button on Video Detail (PDF summary, CSV summary), Comment Explorer (CSV of the current filters), and Compare (PDF comparison). It opens a dialog describing what the report contains: model version, run id and date, coverage, caveats, and the filters used.
2. Submit POST /reports with an Idempotency-Key and { kind, run_ids, filters }. Show the new report in a Reports list (/reports) and in a toast with a link.
3. Poll GET /reports/{id} every 3 s until ready or failed. Ready: 'Download' calls GET /reports/{id}/download which returns { url, expires_at }; navigate to the url. If expired, offer to regenerate. Failed: show the server message and a retry that creates a new report.
4. Reports page: table with kind, source video or comparison, created, status, size, expires; filter by kind.
5. Show the export row limit returned by the server (for example 'up to 100,000 rows') before submitting and when a report was truncated.

API DEPENDENCIES
POST /api/v1/reports { kind: 'csv_comments' | 'csv_summary' | 'pdf_summary' | 'pdf_comparison', run_ids, filters } -> 202 Report
GET /api/v1/reports; GET /api/v1/reports/{id}; GET /api/v1/reports/{id}/download -> { url, expires_at }
interface Report { id: string; kind: string; status: 'queued' | 'generating' | 'ready' | 'failed' | 'expired'; created_at: string; expires_at: string | null; size_bytes: number | null; row_limit: number | null; truncated: boolean; error_code: string | null }

UI AND INTERACTION
Dialogs trap focus; status changes announced politely; downloads use real links or navigation, never data URLs built from guessed content.

STATES
Loading, empty ('No reports yet'), error, success for each view; per-report status text, not color only.

BUSINESS RULES
- Reports are produced only by the server; the browser never assembles report contents from displayed data.
- The report dialog must state if the model's accuracy target is not yet verified (the server returns model.target_verified through GET /model; show its note).

ACCEPTANCE CRITERIA
- Creating the same report twice quickly returns one report (idempotent).
- An expired report cannot be downloaded and offers regeneration.
- A truncated export shows a clear notice.

TESTING
MSW for each kind, status progression, failure, expiry, truncation, and idempotency. Tests for the unverified-accuracy note.

MUST NOT MODIFY
The pages' existing content except adding the button, and src/api/types.ts.
```

## Phase 6: Settings, model monitoring, accessibility, security and production quality

Phase 6 has three prompts: 6.1 Settings and model information, 6.2 Admin monitoring, 6.3 Hardening. This supersedes the two-row Phase 6 listing in section 13.2 (6.1 and 6.2 there both map to R-19, and hardening maps to R-21).

### Prompt 6.1: Settings and model information

```
OBJECTIVE
Add a Settings page backed by the API and a Model page that tells users the truth about the model and its verified accuracy.

RELEVANT EXISTING FILES
Navigation; the existing Settings UI or placeholder if any (the earlier prototype had three local-only controls); form, select, toggle, slider, card and dialog components; src/api/*.

FUNCTIONAL REQUIREMENTS
1. /settings loads GET /me/settings and shows: include neutral comments in reports (toggle), default date range (7, 30, 90 days, all time), low-confidence threshold (slider 0.50 to 0.95 with numeric input), collapse repeated identical comments in aggregates (toggle) with a one-line explanation, timezone (select). Explicit Save button, PATCH /me/settings, dirty-state warning when leaving with unsaved changes, success confirmation.
2. Show next to the confidence slider the server's calibration note if provided ('Uncalibrated' or the threshold at which gold-set accuracy meets the target). Do not suggest a value the server did not supply.
3. Account section: display name edit (PATCH /me), email read-only, and 'Delete my account' which requires typing the email and calls DELETE /me, then signs out. Explain that data is removed within 30 days.
4. Apply settings app-wide: default date range feeds Overview and Analytics; confidence_threshold is read from the API summaries, not recomputed.
5. /model loads GET /model and shows: active model name and version, activation date, supported languages, a plain-language description of how it works (static copy: uses pretrained language models as feature extractors with a trained classifier on top; no text is sent to external AI services), evaluation facts (label source, number of test comments, accuracy with confidence interval, macro F1, per-class recall, confusion matrix as a table, calibration error), and a status line driven only by target_verified: 'Accuracy target of 85% verified on <n> human-reviewed comments' or 'Accuracy target not yet verified'. Never show 85% in any other context.
6. Limitations section (static copy): English only; Romanized Khmer and mixed-language comments may be mis-scored; sarcasm is hard; emojis are ignored by the current model.
7. Footer status chip from GET /health: 'Service OK', 'Degraded' or 'Unavailable', with model version.

API DEPENDENCIES
GET and PATCH /api/v1/me/settings; PATCH and DELETE /api/v1/me
GET /api/v1/model -> { name, version, activated_at, languages: string[], target_verified: boolean, target_note: string | null, evaluation: { label_source, n, accuracy, accuracy_ci_low, accuracy_ci_high, macro_f1, per_class: Record<Sentiment, { precision: number; recall: number; f1: number }>, confusion: number[][], ece: number | null, evaluated_at } | null }
GET /api/v1/health

UI AND INTERACTION
Existing form styling. The confusion matrix is an accessible table with a text description. Destructive dialog uses the existing dialog and a distinct button style.

STATES
Loading, error with retry, success for both pages; when evaluation is null show 'No evaluation has been recorded for this model.' Save failures keep the user's edits.

BUSINESS RULES
- The 85% claim appears only when target_verified is true.
- Evaluation numbers are displayed exactly as returned.
- Settings changes never rewrite past analyses.

ACCEPTANCE CRITERIA
- With target_verified false the page says the target is not yet verified.
- Leaving with unsaved edits prompts; saving persists across reload.
- Account deletion requires the typed email and signs the user out.

TESTING
MSW: settings load, save, validation error, save failure; model with and without evaluation; verified and unverified; deletion flow; status chip in each health state.

MUST NOT MODIFY
Other pages' layouts, existing chart components, and src/api/types.ts (new types go in src/api/settings-types.ts).
```

### Prompt 6.2: Admin monitoring

```
OBJECTIVE
Add an admin area for system monitoring, user management, feedback review and model activation, visible only to admins.

RELEVANT EXISTING FILES
Navigation and router guards (from 4.1), table, card, pill, dialog components, History page components (reuse run rows), src/api/*.

FUNCTIONAL REQUIREMENTS
1. Show an Admin nav item and routes under /admin only when the user's role is 'admin'. Non-admin access shows a 403 page. The server enforces this independently.
2. Overview: GET /admin/overview cards for queue depth and oldest job age per queue, runs by status, failures in the last 24 hours with top error codes, YouTube quota used today against the limit (resets midnight Pacific; show the reset time in the user's timezone), inference latency p50 and p95, and inference readiness.
3. Runs: cross-user table GET /admin/runs with filters; 'Requeue' for stuck runs with confirm.
4. Users: GET /admin/users with search; Disable or Enable and role change with confirm dialogs; the admin cannot disable themselves.
5. Feedback queue: GET /admin/feedback with the comment text, model label, suggested label and note; Accept or Reject (PATCH /admin/feedback/{id}).
6. Models: GET /admin/models with version, status (candidate, active, retired), evaluation summary and label source. 'Activate' calls POST /admin/models/{id}/activate. If the server refuses because the evaluation gate is not met, show its explanation. If the response includes override_allowed = true, offer 'Activate as unverified' requiring a written reason (at least 20 characters) and a second confirmation.
7. All admin tables paginate with cursors and refresh on demand; no automatic polling faster than 15 s.

API DEPENDENCIES
GET /api/v1/admin/overview; GET /api/v1/admin/runs; POST /api/v1/admin/runs/{id}/requeue; GET /api/v1/admin/users; PATCH /api/v1/admin/users/{id} { status?, role? }; GET /api/v1/admin/feedback; PATCH /api/v1/admin/feedback/{id} { status }; GET /api/v1/admin/models; POST /api/v1/admin/models/{id}/activate { override_reason? }

UI AND INTERACTION
Tabs or a side sub-navigation using existing components. Destructive and state-changing actions always confirm and name their target. Results of actions are announced with aria-live.

STATES
Loading, empty (for example 'No pending feedback'), error with retry, success on each tab.

BUSINESS RULES
- The UI never decides authorization; it only hides what the server will refuse.
- Overrides are always explained and audited server-side; the UI cannot skip the reason.
- Admin views show commenter text; do not add copy or export buttons here.

ACCEPTANCE CRITERIA
- A non-admin sees no admin links and gets the 403 page on direct navigation.
- Gate refusal and override flows behave as described.
- Requeue, disable and role change each require a confirm and refresh the row.

TESTING
MSW for admin and non-admin sessions, each tab, gate refusal, override with and without reason, self-disable attempt, 403 responses.

MUST NOT MODIFY
User-facing pages and shared components' existing behavior.
```

### Prompt 6.3: Accessibility, security and production hardening

```
OBJECTIVE
Bring the whole app to production quality: accessibility, resilience, security hygiene and verification, without redesigning anything.

RELEVANT EXISTING FILES
All pages and shared components; router; src/api/*; build configuration; docs/FRONTEND_AUDIT.md.

FUNCTIONAL REQUIREMENTS
1. Accessibility: run axe-core against every route in tests and fix every critical and serious violation. Verify heading order, landmarks, form labels, focus order, visible focus on all interactive elements, focus moved to the page heading on route change, skip-to-content link, dialog focus trap and return, prefers-reduced-motion respected, and text contrast of at least 4.5:1. If a design token fails contrast, change only that token's value minimally and list the change in the report.
2. Charts: every chart has an accessible name, a text summary and a data table alternative.
3. Resilience: an error boundary per route with a retry; a 404 page; session-expiry message that preserves the return path; an offline banner; no unbounded polling (all pollers stop when hidden or unmounted).
4. Security hygiene: remove any dangerouslySetInnerHTML, eval or inline script; external links open only to https://www.youtube.com or https://youtu.be URLs built from IDs and use rel='noopener noreferrer'; confirm no secrets or tokens in the bundle (search the build output); disable production source maps unless explicitly requested; run npm audit and report findings without upgrading major versions unprompted.
5. Performance: route-level code splitting, memoize heavy charts, avoid refetch on focus for unchanged data.
6. Cleanup: remove dead code and unused mock paths listed in docs/FRONTEND_AUDIT.md only if they are unreachable in 'api' mode; keep the mock module for tests and the explicit mock mode.
7. Write Playwright specs (to be run in the repo's CI against the compose stack) for: register, sign in, add a video and watch progress, open Video Detail, filter in Comment Explorer, send feedback, compare two videos, create a report, sign out. Include an axe check in each.
8. Update the frontend README: environment variables (VITE_API_BASE_URL, VITE_DATA_MODE), scripts, how types are updated from the contract, how to run tests.

API DEPENDENCIES
No new endpoints.

UI AND INTERACTION
Visual changes limited to focus rings, skip link, boundary and 404 pages, offline banner, and contrast token fixes.

STATES
Verify all four states on every data view; list any view that lacks one and add it.

BUSINESS RULES
All Standing Rules remain in force. No feature changes.

ACCEPTANCE CRITERIA
- Zero critical or serious axe violations on every route.
- Every flow works with keyboard only.
- Production build output contains no API keys, no 'Demo data' mock module path, and fails if VITE_DATA_MODE=mock.
- Pollers stop when the tab is hidden or the component unmounts (tests).
- npm audit results are reported with a recommendation for each high or critical finding.

TESTING
Vitest and axe for each route; Playwright specs authored and type-checked; unit tests for the boundary and offline banner; run lint, type-check, tests, build.

MUST NOT MODIFY
Page layouts, copy, chart designs, brand colors beyond the minimal contrast token fixes, and src/api/types.ts.
```

---


## 9. Completion directive

Proceed with implementation in the existing project now. Use this one master prompt as the full work order. Preserve the current UI, complete all modules, verify the demo flows, and leave a clean contract-first codebase for Codex. Do not respond with only a plan or ask for the original phase prompts. If anything cannot be completed or verified in the available environment, enumerate it in the acceptance matrix and handoff.
