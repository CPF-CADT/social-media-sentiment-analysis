# Disaster recovery drill · 14 December 2026

**PASS for the disposable native scope.** The separate project used PostgreSQL 56557, Redis 56397, inference 8025, API 8024 and UI 3025 on loopback. Original staging remained separate. See output/sprint/recovery.log, stack.log, restore.log and history.log.

1. A real 512-row import started run 4e3bfa4e-7ef0-495f-94f1-6f09222e7bed. Terminated the disposable scoring worker during analyzing and observed its running lease. Restarted the worker, Redis, PostgreSQL and dispatcher. Advanced the isolated heartbeat timestamp six minutes into the past to exercise stale lease recovery. Actual five-minute timeout duration NOT RUN.
2. Reconciliation completed scoring with 512 predictions and 512 distinct comment IDs. Enqueued a CSV report, restarted Redis and advanced eligible pending timestamps. A 178,152-byte report completed. This checks recovery across restart, without proving precisely when report generation began.
3. Stopped the full disposable stack and ran PostgreSQL alone. First Git Bash drill FAILED because Windows CRLF polluted relation names and command substitution masked SQL errors. Fixed scripts/restore_drill.sh to strip carriage returns and reject failed, empty or nonnumeric counts.
4. Repeated bash scripts/restore_drill.sh with native PostgreSQL tools via PG_EXEC=env, DB=postgres and PGROLE=postgres. PASS. Dump SHA-256 b0d7074226c55c04bafe00391ca65c3a92fe24468ce85e2c13fb6a3c0dba860c. Restored into a temporary database in three seconds. Revision 001 and all 19 table counts matched including 512 comments, memberships, predictions and cache entries, two tasks and one run. The script removed its disposable copy.
5. Restarted all application processes using retained storage. Confirmed health, the same 512 unique predictions and byte-identical CSV SHA-256 9aa2439794e18c32cdb3ab9d588e0fc4b3aeac7cb500dd209463e9b397757eb7. Shut down the drill.

## Operational recovery

BLOCKED — owner RPO and RTO, approved encrypted repository, access policy and escrow. A proposed nightly schedule implies up to 24 hours of loss after a successful backup. The restore timing excludes infrastructure, registry, validation and cutover. Do not promise a three-second RTO.

Use [backup_host.sh](../scripts/backup_host.sh) with a dedicated initialized Restic repository and independent password file. Store database credentials, service secrets, reviewed manifest pin and repository credentials separately under dual control. Verify encrypted off-site snapshots, retention, restore permissions and escrow retrieval before relying on them. Schedule pruning in a separate approved maintenance window.

Before migrations drain writers, take and verify a fresh backup and retain compatible images. Restore the selected snapshot into a new private project. Verify db.sha256, restore via pg_restore --exit-on-error into an empty database, compare revision and counts to the backup inventory, restore the approved registry read-only, and start with a clean isolated queue. Inspect stale tasks before dispatch. Confirm version, ownership, sample totals and signed exports before switching traffic. Retain the former database for rollback. Never drop the source or reuse a production Redis during rehearsal.
