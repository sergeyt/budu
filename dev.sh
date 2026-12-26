#!/usr/bin/env bash
# Manage the production stack (deploy/compose.yml) on the server.
#
# Usage:
#   ./dev.sh [up]               # build and start whatever changed
#   ./dev.sh restart [service]  # recreate containers, re-reading deploy/.env
#   ./dev.sh stop               # stop containers, keep the data
#   ./dev.sh status
#   ./dev.sh logs [service]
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
  *)
    sed -n '2,11p' "$(basename "$0")"
    exit 1
    ;;
esac
