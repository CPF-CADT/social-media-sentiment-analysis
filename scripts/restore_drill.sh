#!/usr/bin/env bash
# Back up the Compose PostgreSQL database, restore it into a throwaway database
# and compare. Stop the API and workers first so row counts cannot change:
#   docker compose stop api worker-collect worker-score worker-reports worker-topics reconciler
#   bash scripts/restore_drill.sh
#   docker compose start api worker-collect worker-score worker-reports worker-topics reconciler
# The backup holds user data: it is written to backups/, which must not be committed.
# PG_EXEC overrides how PostgreSQL tools are run (default: inside the Compose service).
set -euo pipefail
PG_EXEC=${PG_EXEC-docker compose exec -T postgres}
DB=${DB:-creator}
PGROLE=${PGROLE:-creator}
COPY=restore_drill_$(date +%s)
OUT=${OUT:-backups}
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
FILE=$OUT/$DB-$STAMP.dump

sql() { $PG_EXEC psql -X -U "$PGROLE" -d "$1" -v ON_ERROR_STOP=1 -At -c "$2" | tr -d '\r'; }
counts() {
  local table count
  sql "$1" "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1" | while read -r table; do
    count=$(sql "$1" "SELECT count(*) FROM public.\"$table\"" </dev/null) || return 1
    [[ "$count" =~ ^[0-9]+$ ]] || return 1
    printf '%s %s\n' "$table" "$count"
  done
}

umask 077
mkdir -p "$OUT"
$PG_EXEC pg_dump -U "$PGROLE" -Fc "$DB" > "$FILE"
sha256sum "$FILE" > "$FILE.sha256"
sha256sum -c "$FILE.sha256" >/dev/null
$PG_EXEC pg_restore --list < "$FILE" >/dev/null

start=$(date +%s)
sql postgres "CREATE DATABASE $COPY" >/dev/null
trap 'sql postgres "DROP DATABASE IF EXISTS $COPY" >/dev/null' EXIT
$PG_EXEC pg_restore -U "$PGROLE" -d "$COPY" --exit-on-error < "$FILE"
seconds=$(($(date +%s) - start))

version=$(sql "$DB" "SELECT version_num FROM alembic_version")
[[ -n "$version" ]] || exit 1
[ "$version" = "$(sql "$COPY" "SELECT version_num FROM alembic_version")" ] || { echo "FAIL: Alembic version differs"; exit 1; }
source_counts=$(counts "$DB")
copy_counts=$(counts "$COPY")
[[ -n "$source_counts" ]] || exit 1
[ "$source_counts" = "$copy_counts" ] || { echo "FAIL: row counts differ"; diff <(echo "$source_counts") <(echo "$copy_counts"); exit 1; }

echo "PASS"
echo "backup:          $FILE"
echo "sha256:          $(cut -d' ' -f1 "$FILE.sha256")"
echo "taken (UTC):     $STAMP"
echo "restore seconds: $seconds"
echo "alembic version: $version"
echo "$source_counts" | sed 's/^/  /'
