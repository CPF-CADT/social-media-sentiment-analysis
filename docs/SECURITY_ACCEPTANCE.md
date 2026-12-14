# Security acceptance · 14 December 2026

| Check | Status | Evidence |
|---|---|---|
| Gitleaks 8.30.1 | PASS | Verified CLI archive against published checksum. Redacted --all scan covered 31 commits, no findings under repository exclusions. Existing .gitleaksignore excludes a historical revoked key. Revocation itself was not revalidated |
| Python advisory lookup | PASS | output/sprint/backend.log, inference_service.log and fasttext.log. No known findings for pinned versions. Torch CPU build normalized for lookup. This does not verify wheel contents |
| Bun | PASS | bun.log, 298 packages, no known findings |
| Trivy for both current images | BLOCKED | Docker Engine unavailable. [Baseline CI](https://github.com/CPF-CADT/social-media-sentiment-analysis/actions/runs/49130996329) passed both image jobs for 7930629 with fixable HIGH/CRITICAL policy. Rebuild and rescan the new candidate before release |
| Authorization and tenancy | PASS | final-tests.log, test_api, test_flow, test_live and test_more cover owner denial, session rotation, CSRF, Redis throttling, report session ownership, spreadsheet formula quoting and admin activation denial |
| Secret handling | PASS | test_release and runtime validation reject unsafe production configuration. scripts/production_env.py generated distinct random host-only secrets in a disposable config. No production secrets provisioned |
| Local ports | PASS | ports.log showed both databases, Redis instances and inference servers bound only to 127.0.0.1 |
| Native access logging | FAIL then PASS | redaction.log found five signed URL records in earlier native logs. No sample bearer tokens, selected credentials or sample comment string matched. The lifespan now suppresses raw Uvicorn access logging. test_access_logging_uses_route_templates passed. A real 1,955-byte PDF returned 200 and the log contained /api/v1/reports/{id}/file without query values |
| Public TLS, trusted forwarding and production log inspection | BLOCKED | No approved host, domain or production logs |

The new proxy configuration replaces forwarded IP headers with the connecting address. Uvicorn trusts only the fixed proxy IP. Direct API publication is removed. The default local Nginx stack still uses shared proxy throttling. The production overlay assumes Caddy is the first public hop. Validate per-IP limits from two approved clients, forwarded header replacement and the email throttle before release. Never set wildcard trust. If a CDN is added, review the trust chain first.

Keep raw backups, residual local logs, cookies, token files and model packages restricted. Do not upload output/. Redacted evidence is retained locally. Production log sampling must include failure paths and both proxy and application logs. No live third-party probes were run.
