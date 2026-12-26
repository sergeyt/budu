#!/usr/bin/env bash
# Replace the production database with a dump made by deploy/backup.sh.
#
# Usage: deploy/restore.sh [--yes] path/to/budu-....dump
#
# The dump is loaded into a scratch database first, so a bad file leaves the
# current data untouched.

set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
COMPOSE=(docker compose -f "$DIR/compose.yml")

YES=0
if [[ "${1:-}" == "--yes" ]]; then
  YES=1
  shift
fi
file="${1:-}"
if [[ ! -f "$file" ]]; then
  echo "usage: $0 [--yes] <dump file>" >&2
  exit 1
fi

if [[ "$YES" != "1" ]]; then
  read -r -p "Replace ALL current data with $file? Type 'restore': " answer
  if [[ "$answer" != "restore" ]]; then
    echo "Aborted."
    exit 1
  fi
fi

db() {
  "${COMPOSE[@]}" exec -T db "$@"
}

db dropdb -U budu --if-exists budu_restore
db createdb -U budu budu_restore
db pg_restore -U budu -d budu_restore --no-owner --exit-on-error < "$file"

"${COMPOSE[@]}" stop web budu-bot
db dropdb -U budu --force budu
db psql -U budu -d postgres -v ON_ERROR_STOP=1 -c "ALTER DATABASE budu_restore RENAME TO budu"
"${COMPOSE[@]}" up -d --wait web budu-bot
echo "Restored $file"
