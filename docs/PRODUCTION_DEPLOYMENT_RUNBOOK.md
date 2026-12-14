# Production deployment runbook · 14 December 2026

**BLOCKED. No hosting account, approved DNS name, deployment authorization, final model, recovery objectives or off-site destination was supplied.** This is a proposed single Linux host. No infrastructure has been published.

## Capacity assumptions

Start testing at 4 vCPU, 12 GiB RAM and 80 GiB encrypted SSD. Assume one resident inference process, one scoring worker, one worker each for collection, reports and topics, three concurrent queued runs per user and two interactive users. These are planning assumptions. The FastText package occupies 1,613,661,290 bytes. Allow 4 GiB for two versions, 20 GiB for images and build cache, 20 GiB for PostgreSQL and WAL, 20 GiB for dump staging and 16 GiB headroom. Allow 2 GiB for inference, 4 GiB for the other processes, 2 GiB for SQL/Redis and 4 GiB for OS and transients. Recalculate for the final model before purchase. At 100 Mbit/s a 20 GiB upload takes at least 29 minutes without overhead. Check upstream capacity, upload limits and retention growth.

## Preflight on the approved host

1. Use /srv/creator, Linux Docker Engine and Compose supporting !reset and !override. Verify 172.29.203.0/24 is free. Run the [Docker drill](DOCKER_RUNTIME_VERIFICATION.md) on an isolated network before proceeding. Require successful image scans and an immutable release revision.
2. Install the approved final package under models/registry. Verify provenance, hashes and offline snapshots. Export DOMAIN, MODEL_VERSION and TRUSTED_MANIFEST_SHA256 from the reviewed release record. Generate host-only credentials exactly once before initialization.

```bash
cd /srv/creator
umask 077
python3 scripts/production_env.py "$DOMAIN" "$MODEL_VERSION" "$TRUSTED_MANIFEST_SHA256" .env
export COMPOSE_FILE=docker-compose.yml:infra/production.compose.yml
docker compose config -q
docker compose build
docker compose up -d initialize postgres redis migrate frontend inference api worker-collect worker-score worker-topics worker-reports reconciler
docker compose ps -a
docker compose exec api python /srv/start.py app python -m backend.cli admin operator@example.org
docker compose exec api python /srv/start.py app python -m backend.cli register-model
```

Substitute the operator email and enter credentials interactively. Keep .env owner-only and escrow it separately. The generator enforces production mode, disables overrides, automatic users and YouTube, and refuses existing files. Remove conflicting exported settings. Verify actual container settings without printing secrets. The current inference image supports the final frozen ensemble. Follow [model onboarding](MODEL_REPLACEMENT_GUIDE.md). Restrict ingress to internal acceptance users during qualification.

3. Prepare DNS A and only working AAAA records. Restrict SSH to an operator VPN. At the provider firewall deny unsolicited inbound connections except approved web ports TCP 80 and 443. Keep 9180 host-only. Verify Docker NAT rules independently. Permit required DNS, time sync, registry, ACME and backup egress. No DB, Redis, API, inference or dashboard port may be public.
4. With approval for domain and TLS provisioning, start the edge via `docker compose up -d proxy`. Caddy persists certificates and renews automatically. Check certificate chain, redirects, renewal logs and expiration alerts. Restrict traffic until all gates pass. The overlay sets body limits, CSP, HSTS, referrer and frame policies. Verify preflight, invalid Origin, CSRF, separate client throttling and spoofed forwarding rejection. Never use the placeholder validation domain as a live target.
5. Configure [monitoring](MONITORING_AND_ALERTING.md) and complete [restore](DISASTER_RECOVERY_REPORT.md). Verify production health and qualified version through the approved HTTPS origin. Exercise two disposable tenants, registration, login, refresh, mapped CSV, genuine scoring, SQL counts, dashboard, explorer, feedback, topics, recommendations, comparison, both signed downloads, cross-owner denial and logout. Test recovery on a disposable equivalent stack. Record response IDs and sanitized evidence. All domain checks remain NOT RUN.
6. Require release owner approval before admitting traffic. On failure withdraw ingress, drain writes, restore compatible images and model, and use the isolated database recovery procedure if migration compatibility is uncertain.

**PASS for configuration only.** A disposable generated environment and merged Compose config parsed. Only proxy published ports. Caddy 2.11.9 validated the Caddyfile with a placeholder hostname. Pin the reviewed image digests before deployment.
