# Creator Insights implementation status

M7 through M10 are partially implemented. See [release decision](RELEASE_READINESS.md) for the remaining verification gates. The earlier M0–M6 inventory describes the integration baseline.

Local integration is partially accepted. Production release is blocked. See [acceptance](ACCEPTANCE_MATRIX.md), [checks](TEST_REPORT.md), [integration](API_INTEGRATION_REPORT.md) and [startup](DEPLOYMENT_GUIDE.md).

| Milestone | Delivered | Open |
| --- | --- | --- |
| M0 | Research inventory, export audit, generated OpenAPI and TypeScript, HTTP method and path tests | Validate every successful payload against deployed services |
| M1 | Alembic, PostgreSQL, cookie rotation, CSRF, registration, onboarding, account deletion, role and owner checks | Production email delivery and exhaustive permission matrix |
| M2 | Resident service, manifest checks, evaluation tooling, active version and unavailable states | Trusted artifact, pinned offline dependencies, independent gold and benchmark |
| M3 | CSV upload, YouTube validation, quota and collection controls, Redis queues, retries, recovery | Authorized access and policy approval, worker crash drills |
| M4 | Run analytics, comparison, comment filters, feedback, topics, rules, CSV and PDF downloads | Full recommendation coverage and scale testing |
| M5 | Health, audit, metrics, administration, proxy, images, Compose, CI | Run Docker and CI, TLS, backups and operational review |
| M6 | Backend, UI, contract and browser tests, runbooks | Real inference, authorized upstream and release environment verification |

The exported React application is integrated in place. Development demo identities are explicit and isolated from API mode. The normal UI uses same-origin /api/v1. See frontend/src/api and frontend/src/pages for transport and screens. Previous frontend/docs records describe the export at handoff.

The existing research result of 73.46% does not establish the 85% target. The filtered 86.02% result covers only 59.15% of examples. Keep promotion blocked pending independent verification on at least 1,500 adjudicated unseen examples. No training, model substitution or live collection occurred during integration.
