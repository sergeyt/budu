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
#   ./dev.sh super-admin <telegram_user_id>  # make this player a super-admin
#   ./dev.sh sql [query]        # run a query; without one, open psql (or pipe SQL in)
#   ./dev.sh prune              # remove unused images and build cache, keep the data
#   ./dev.sh install-docker     # install or update Docker Engine (Ubuntu)
#
# Services: caddy, web, db, bot

set -euo pipefail

cd "$(dirname "$0")"

# A new server installs Docker before it has a deploy/.env.
if [[ "${1:-}" != "install-docker" && ! -f deploy/.env ]]; then
  echo "Missing deploy/.env — copy deploy/.env.example and fill it in." >&2
  exit 1
fi

COMPOSE=(docker compose -f deploy/compose.yml)
PSQL=(psql -U budu -d budu -v ON_ERROR_STOP=1)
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
  super-admin)
    if [[ $# -ne 1 || ! "$1" =~ ^[1-9][0-9]{0,17}$ ]]; then
      echo "usage: ./dev.sh super-admin <telegram_user_id>" >&2
      exit 1
    fi
    # Creates the user if they have never talked to the bot. The bot fills in
    # their name on first contact.
    "${COMPOSE[@]}" exec -T db "${PSQL[@]}" -c "
      INSERT INTO users (id, telegram_user_id, role)
      VALUES ('tg_$1_' || substr(md5(random()::text), 1, 12), $1, 'SUPERADMIN')
      ON CONFLICT (telegram_user_id)
        DO UPDATE SET role = 'SUPERADMIN', updated_at = now()
      RETURNING id, name, telegram_username, role;"
    ;;
  sql)
    if [[ $# -gt 1 ]]; then
      echo "usage: ./dev.sh sql ['query']" >&2
      exit 1
    fi
    if [[ $# -eq 1 ]]; then
      "${COMPOSE[@]}" exec -T db "${PSQL[@]}" -c "$1"
    elif [[ -t 0 ]]; then
      "${COMPOSE[@]}" exec db "${PSQL[@]}"
    else
      "${COMPOSE[@]}" exec -T db "${PSQL[@]}"
    fi
    ;;
  prune)
    # Affects every project on this Docker host. Volumes are never touched.
    # The next build downloads base images again and starts without a cache.
    docker image prune --all --force
    docker builder prune --all --force
    docker system df
    ;;
  install-docker)
    if ! command -v apt-get >/dev/null 2>&1; then
      echo "install-docker needs apt-get, so run it on the server." >&2
      exit 1
    fi
    SUDO=()
    if [[ $EUID -ne 0 ]]; then
      SUDO=(sudo)
    fi
    # Stay with Docker's own packages if the server already has them.
    if dpkg -s docker-ce >/dev/null 2>&1; then
      packages=(docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin)
    else
      packages=(docker.io docker-buildx docker-compose-v2)
    fi
    "${SUDO[@]+"${SUDO[@]}"}" apt-get update
    "${SUDO[@]+"${SUDO[@]}"}" apt-get install -y --no-remove "${packages[@]}"
    docker --version
    docker buildx version
    docker compose version
    ;;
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
    sed -n '2,16p' "$(basename "$0")"
    exit 1
    ;;
esac
