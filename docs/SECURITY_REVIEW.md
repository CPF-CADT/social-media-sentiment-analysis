# Security review, 13 December 2026

**Scope** Local source and installed dependencies. No production secrets were requested, no external deployment performed and no live YouTube access enabled.

| Control | Evidence and residual risk |
| --- | --- |
| Python | pip-audit initially found 23 advisories across cryptography, pytest and python-multipart in the API and test environment. The inference scan found 20 across sentence-transformers, transformers and Starlette. Looking up the base PyTorch version added nine findings. Updated the affected pins and FastAPI/Pydantic compatibility. Frozen installed lists rescanned with no known findings across 52 API/test and 61 inference packages. PyTorch 2.13.0+cpu was checked as 2.13.0. This does not audit vendor-specific native binaries. |
| Frontend | Bun 1.4.5 audit at high severity returned no vulnerabilities for 298 packages. Prior production build rejected mock mode and checked specific demo markers. Keep bun.lock frozen. |
| Credentials | detect-secrets scanned backend, inference_service, ml, tests, infra, frontend/src and .github with all-files mode. Four keyword hits were reviewed. Two were password validation messages, one a test login literal and one an explicit test API-key placeholder. No live secret identified in that scan. It did not cover Git history, personal datasets or production logs. Require Gitleaks in CI. |
| Authentication | CSRF and owner checks, Redis sliding windows and role tests. Production override disabled. Compose initialization requires distinct production secrets of at least 32 characters. Supply generated high-entropy values. API currently ignores forwarded headers so proxy users may share an IP bucket. Configure a trusted edge and test client attribution before public traffic. |
| Upload and downloads | File extension, size, strict CSV parsing, row limits and column validation. Added invalid-file rejection tests. Report CSV cells escape dangerous formula prefixes. Signed-link ownership and expiration need continued regression testing. Keep proxy upload limits and storage quotas. |
| Service isolation | Internal token, offline loading, read-only registry and independent manifest digest required. Only load reviewed joblib artifacts. The Cardiff checkpoint requires the pinned digest and restricted weights loading. No pickle safety guarantee for arbitrary files. Protect Redis and PostgreSQL privately and keep test hooks out of images. |
| Logs | Proxy access logs and Uvicorn access logs disabled. Application failures log request ID and exception type. Verify redaction in worker exceptions, telemetry and edge logs before production. |

## Reproduce

Both generated Linux runtime locks were also checked separately with pip-audit and no known advisories were returned. Linux image installation and native library scanning remain pending.

Use separate clean environments. Install backend/dev.txt with backend/runtime.lock as constraints for Linux, and inference_service/runtime.lock in the inference environment. Export `uv pip freeze --python PATH` for each. For advisory lookup only, remove the local +cpu suffix on the torch line. Run `uvx pip-audit --disable-pip --no-deps -r frozen.txt` separately on each complete freeze. The two service locks deliberately resolve different versions of some packages. The advisory scan checks versions, not package file hashes. Rebuild and scan the actual images with the CI jobs before release.

Run `bun audit --audit-level=high` under frontend. Run `uvx detect-secrets scan backend inference_service ml tests infra frontend/src .github --all-files` and inspect findings without publishing credentials. Complete image, TLS, infrastructure, production log, penetration and independent authorization reviews before sign-off.
