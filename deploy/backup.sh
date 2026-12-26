#!/usr/bin/env bash
# Dump the production database to BACKUP_DIR and optionally copy it off-server.
# Reads BACKUP_* from deploy/.env; variables already set take precedence.

set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
COMPOSE=(docker compose -f "$DIR/compose.yml")

setting() {
  local value="${!1:-}"
  if [[ -z "$value" && -f "$DIR/.env" ]]; then
    value="$(sed -n "s/^$1=//p" "$DIR/.env" | tail -n1)"
  fi
  printf '%s' "$value"
}

BACKUP_DIR="$(setting BACKUP_DIR)"
KEEP_DAYS="$(setting BACKUP_KEEP_DAYS)"
REMOTE="$(setting BACKUP_REMOTE)"

# A missing directory usually means the volume is not mounted.
if [[ -z "$BACKUP_DIR" || ! -d "$BACKUP_DIR" ]]; then
  echo "error: BACKUP_DIR is not set or does not exist: '$BACKUP_DIR'" >&2
  exit 1
fi

umask 077
file="$BACKUP_DIR/budu-$(date -u +%Y%m%dT%H%M%SZ).dump"
trap 'rm -f "$file.partial"' EXIT

"${COMPOSE[@]}" exec -T db pg_dump -U budu -d budu -Fc > "$file.partial"
# Fails on a truncated or empty dump.
"${COMPOSE[@]}" exec -T db pg_restore --list < "$file.partial" > /dev/null
mv "$file.partial" "$file"
echo "Wrote $file"

find "$BACKUP_DIR" -maxdepth 1 -name 'budu-*.dump' -mtime "+${KEEP_DAYS:-14}" -delete

if [[ -n "$REMOTE" ]]; then
  rclone copy "$file" "$REMOTE"
  echo "Copied to $REMOTE"
else
  echo "warning: BACKUP_REMOTE is not set, the backup exists only on this server" >&2
fi
