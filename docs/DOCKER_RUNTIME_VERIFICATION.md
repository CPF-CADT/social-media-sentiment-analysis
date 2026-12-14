# Docker runtime verification · 14 December 2026

Commands used the repository Compose file and isolated project insights-sprint. See output/sprint/docker.log and docker-*.log.

| Command | Status | Evidence |
|---|---|---|
| docker compose config -q | PASS | exit 0 |
| docker compose build | FAIL | exit 1, Docker engine pipe missing |
| docker compose up -d --build | FAIL | exit 1, same engine failure |
| docker compose ps -a | FAIL | exit 1 |
| docker compose logs --tail=200 | FAIL | exit 1 |

**BLOCKED** — Windows npipe:////./pipe/docker_engine was unavailable. There is no container health or Docker networking evidence. The separate native drill cannot certify Compose.

On an isolated Linux Docker host repeat the five commands. Require initialize and migrate exit 0, PostgreSQL revision 001, healthy Redis with AOF and persistent db/cache volumes. Confirm frontend and Nginx proxy serve / and /api/v1/health. Verify API readiness, four distinct worker subscriptions (collect, score, reports, topics), reconciler heartbeat under 60 seconds and a read-only /registry. Restart without deleting volumes and compare the original run and signed report contents. Preserve restricted logs.

The base inference image targets frozen-ensemble-v1. The provisional loader requires a separate FastText runtime and explicit local test settings. The backend's loopback checks exclude normal Compose DNS names. Do not relax those checks or count a bare container as working FastText. Real provisional inference was verified only on native loopback. For production use the qualified final package, check its digest and version against the resident model and require analysis_ready, verified status and an actual scored CSV.

The optional [production overlay](../infra/production.compose.yml) replaces Nginx with Caddy for public TLS. Its rendered port map and Caddy syntax passed separately. Public deployment remains BLOCKED.
