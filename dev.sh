#!/usr/bin/env bash
# Manage the production stack (deploy/compose.yml) on the server.
#
# Usage:
#   ./dev.sh [up]               # build and start whatever changed
#   ./dev.sh restart [service]  # recreate containers, re-reading deploy/.env
#   ./dev.sh stop               # stop containers, keep the data
#   ./dev.sh status
#   ./dev.sh logs [service]
#   ./dev.sh reset-db [--no-backup]  # back up, DELETE ALL DATA, start fresh
#
# Services: caddy, web, db, bot

set -euo pipefail

cd "$(dirname "$0")"

if [[ ! -f deploy/.env ]]; then
  echo "Missing deploy/.env — copy deploy/.env.example and fill it in." >&2
  exit 1
fi

COMPOSE=(docker compose -f deploy/compose.yml)
cmd="${1:-up}"
if [[ $# -gt 0 ]]; then
  shift
fi

case "$cmd" in
  up)
    "${COMPOSE[@]}" up -d --build --remove-orphans "$@"
    "${COMPOSE[@]}" ps
    ;;
  restart)
    "${COMPOSE[@]}" up -d --build --force-recreate --remove-orphans "$@"
    "${COMPOSE[@]}" ps
    ;;
  stop) "${COMPOSE[@]}" stop "$@" ;;
  status) "${COMPOSE[@]}" ps "$@" ;;
  logs) "${COMPOSE[@]}" logs -f --tail=100 "$@" ;;
  reset-db)
    if [[ $# -gt 0 && "$*" != "--no-backup" ]]; then
      echo "usage: ./dev.sh reset-db [--no-backup]" >&2
      exit 1
    fi
    read -r -p "Delete ALL data in the production database? Type 'reset': " answer
    if [[ "$answer" != "reset" ]]; then
      echo "Aborted."
      exit 1
    fi
    # Build first, so a failed build leaves the running app and data alone.
    "${COMPOSE[@]}" build web bot
    "${COMPOSE[@]}" up -d --wait db
    # Stopped before the backup, so no change is missed.
    "${COMPOSE[@]}" stop web bot
    if [[ "${1:-}" != "--no-backup" ]] && ! deploy/backup.sh; then
      "${COMPOSE[@]}" start web bot
      echo "Backup failed, nothing was deleted. Fix it or pass --no-backup." >&2
      exit 1
    fi
    "${COMPOSE[@]}" exec -T db dropdb -U budu --if-exists --force budu
    "${COMPOSE[@]}" exec -T db createdb -U budu budu
    # The web container applies the migrations when it starts.
    "${COMPOSE[@]}" up -d --wait --remove-orphans
    "${COMPOSE[@]}" ps
    ;;
  *)
    sed -n '2,12p' "$(basename "$0")"
    exit 1
    ;;
esac
