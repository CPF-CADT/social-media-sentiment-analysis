# Monitoring and alerting · 14 December 2026

**PASS for local health observations. NOT RUN on a production host.** The native health endpoint returned healthy SQL, Redis, inference, four queue subscriptions and reconciler. Provisional verification correctly remains unverified. Public monitoring and delivery are BLOCKED on host access and a named on-call receiver.

Install infra/creator.cron in /etc/cron.d on the approved Linux host. Use root-owned /etc/creator/ops.env with mode 0600 and exported ORIGIN, MODEL_VERSION, RESTIC_REPOSITORY, RESTIC_PASSWORD_FILE, KEEP_DAILY, KEEP_WEEKLY and KEEP_MONTHLY. Configure provider credentials through a protected service identity. Install Restic, Bash, Python 3, flock, Compose and a working journal forwarding agent. Set retention with the owner. Never source untrusted files.

scripts/check_host.py samples every five minutes. A nonzero exit triggers daemon.alert via logger. Cron captures individual alert names. Route both streams to the authorized on-call system, test delivery and add an independent missing-heartbeat alarm after ten minutes. Sample host and container CPU with the provider agent. The bundled CPU test uses one-minute load as a saturation proxy. The probe expects Linux and the default Docker data path. Caddy metrics stay on 127.0.0.1:9180. API /metrics requires admin authorization. The local script invokes the same overview code inside the container to avoid storing an admin token.

| Signal and initial threshold | Operator action |
|---|---|
| Public health unreachable or >2 s, 5xx or API duration >5 s in five minutes | Check edge, certificate, request ID, dependencies and recent deploy. Roll back sustained regressions |
| Database or Redis unavailable | Stop writes if persistence is uncertain. Inspect storage and recovery logs before reconnecting |
| Worker, dispatcher or queue depth >100 or oldest job >300 s | Inspect subscriptions, stale leases and capacity. Restart only affected service and reconcile before manual retry |
| Version drift, unverified model, inference unready, inference p95 >5 s or failed runs in 24 h | Pause scoring. Inspect hashes, service logs and failures by code. Restore last qualified pin |
| CPU load >90% of cores, memory available <10%, disk free <20% | Inspect competing jobs, memory and WAL growth. Limit intake or expand capacity |
| Backup missing or older than 26 h | Page storage owner, inspect repository reachability, retry and verify restore |

The scheduled backup runs at 02:15 host time. Confirm timezone and adjust to the approved RPO. No receiver, automated backup, certificate renewal or live failover alert has been commissioned.
