#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${RESTIC_REPOSITORY:?encrypted remote repository required}" "${RESTIC_PASSWORD_FILE:?}"
: "${KEEP_DAILY:?}" "${KEEP_WEEKLY:?}" "${KEEP_MONTHLY:?}"
case "$RESTIC_REPOSITORY" in sftp:*|s3:https://*|rest:https://*) ;; *) exit 2;; esac
state=/var/lib/creator-backup
mkdir -p "$state"
exec 9>"$state/lock"
flock -n 9 || exit 1
tmp=$(mktemp -d "$state/export.XXXXXXXX")
trap 'rm -f -- "$tmp/db.dump" "$tmp/db.sha256"; rmdir -- "$tmp"' EXIT
docker compose exec -T postgres pg_dump -U creator -Fc creator > "$tmp/db.dump"
docker compose exec -T postgres pg_restore --list < "$tmp/db.dump" >/dev/null
(cd "$tmp"; sha256sum db.dump > db.sha256; sha256sum -c db.sha256)
restic backup --tag creator "$tmp" models/registry
restic check
restic forget --tag creator --group-by host,tags --keep-daily "$KEEP_DAILY" --keep-weekly "$KEEP_WEEKLY" --keep-monthly "$KEEP_MONTHLY"
touch "$state/success"
