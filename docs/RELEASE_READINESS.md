# Release decision

## FastText staging update

**Private staging ready. Public activation remains blocked.** On 14 December 2026 the reproduced provisional-fasttext-repro-20261214-01 package was registered as aaad92fc-7ba6-4210-be9b-bf58383b4b2d and activated with an audited test-only reason. Health reported analysis_ready true, model_state provisional and verification unverified. Independent qualification remains mandatory for production. The research split result is 88.03% accuracy and 88.04% macro-F1.

The native stack uses a dedicated PostgreSQL instance on loopback 56555, Redis 56395, API 8014, inference 8015 and UI 3015. YouTube is disabled. The application uses the real API transport and APP_ENV=test. Protect local credentials and keep this host private. The previous ZIP predates the provisional integration. No application rebuild or external deployment occurred.

[Model setup](MODEL_INTEGRATION_GUIDE.md) · [Run evidence](ACCEPTANCE_MATRIX.md) · [Benchmark](INFERENCE_BENCHMARK.md)

## Earlier release review before FastText activation

**Proceed to isolated staging. Hold public scoring.** Native service and application checks passed with an intentionally unavailable model. Docker Compose parsed successfully. The engine pipe was missing, so container startup and recovery still require a Docker host. Verify TLS, client throttling, backup restore and service restart using the [hosting checklist](HOSTING_CHECKLIST.md). Require the [model gate](MODEL_INTEGRATION_GUIDE.md) and a successful real CSV acceptance run before enabling analysis. Keep YouTube disabled until independently authorized.

## Historical notes

The current review supersedes earlier counts, environment observations and procedures.

## Decision · 13 December 2026

**Hold production.** Local API mode is usable for session, validation, CSV persistence and recovery review. On the isolated stack, PostgreSQL, Redis, dispatcher and all four queue subscriptions reported OK. The authenticated inference metadata request returned 503 ARTIFACT_MISSING. No model_versions row existed. The repository lacks models/registry/manifest.json and the trusted registry bundle. Only a Cardiff cache directory was found under output/hub. The adjacent legacy joblib lacks trusted deployment provenance and was left unopened.

Release requires the reviewed manifest and trusted digest, matching artifact, research hash, runtime and all five pinned offline snapshots, successful warmup, registry match and independent adjudication on at least 1,500 examples meeting the 85% accuracy gate. No accuracy was established here. Run the [verified CSV acceptance check](UAT_REPORT.md) and browser success branch before promotion. Live collection also needs approval, API credentials, retention and a per-user grant for a known public video. Docker CLI was absent, so Compose networking, Nginx and container recovery remain unverified. No external deployment occurred.

## Earlier review and supporting notes

**Hold production.** The local product can be reviewed with explicit fixtures and model-unavailable behavior. No external deployment or authorized live collection occurred.

| Stage | Evidence | Required next evidence |
| --- | --- | --- |
| M7 | Revision pins, offline checks, manifest hashing, guarded activation, evaluation and benchmark tools | Approved train and evaluation files, reviewed bundle, 85% on independent gold, real CSV acceptance, benchmark and rollback drill |
| M8 | Local PostgreSQL, Alembic, Redis and RQ tests, Compose static review | Docker CLI unavailable. Run whole stack, interruption and restore checks |
| M9 | Backend and earlier browser tests, dependency review and expanded negative cases | Full device, security, role, recommendation, accessibility and load acceptance |
| M10 | Manual candidate packaging after workflow gates and operator runbook | Run hosted CI, inspect image findings, sign artifacts, approve target infrastructure and release separately |

Manual workflow dispatch produces a source candidate only after required checks. The archive excludes data, ignored weights, local environment and caches. Verify its checksum and separately provision the model. External publishing and infrastructure deployment are intentionally disabled. Candidate generation is not approval to deploy.

Do not enable live collection until authorization, ownership verification, licensing, retention and deletion policy are approved. Require TLS termination, secret rotation, tenant isolation review, verified recovery, monitoring ownership and tested resource budgets. See [security](SECURITY_REVIEW.md), [model verification](MODEL_VERIFICATION_REPORT.md), [benchmark](INFERENCE_BENCHMARK.md), [UAT](UAT_REPORT.md) and [operations](DEPLOYMENT_GUIDE.md).
