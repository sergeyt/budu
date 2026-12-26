#!/usr/bin/env bash
# Re-deploy the production stack on the VPS (deploy/compose.yml).
# Run on the VM from anywhere; requires git + docker compose.
#
# Usage:
#   ./scripts/redeploy.sh
#   ./scripts/redeploy.sh --no-pull   # rebuild/restart without git pull

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PULL=1
for arg in "$@"; do
  case "$arg" in
    --no-pull) PULL=0 ;;
    -h|--help)
      sed -n '2,8p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 1
      ;;
  esac
done

COMPOSE=(docker compose -f deploy/compose.yml)

if [[ ! -f deploy/.env ]]; then
  echo "Missing deploy/.env — copy deploy/.env.example and fill it in." >&2
  exit 1
fi

if [[ "$PULL" -eq 1 ]]; then
  echo "==> git pull"
  git pull --ff-only
fi

echo "==> ${COMPOSE[*]} up -d --build --remove-orphans"
"${COMPOSE[@]}" up -d --build --remove-orphans

echo "==> status"
"${COMPOSE[@]}" ps
echo
echo "==> recent logs"
"${COMPOSE[@]}" logs --tail=50 bot
echo
echo "Done. Follow logs with: ${COMPOSE[*]} logs -f bot"
