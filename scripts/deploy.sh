#!/usr/bin/env bash
# Deploy the production stack from this Mac to the Hetzner VPS (git pull + docker compose).
#
# Usage:
#   ./scripts/deploy.sh
#   ./scripts/deploy.sh --no-push   # skip local git push
#   ./scripts/deploy.sh --logs      # follow logs after rebuild
#
# Pushes the current branch, SSHs to the VM (key auth, see ~/.ssh/config),
# then runs scripts/redeploy.sh (git pull --ff-only + compose rebuild).
# Remote dir: ~/budu. Override:
#   DEPLOY_HOST=root@1.2.3.4 DEPLOY_DIR=/root/budu ./scripts/deploy.sh

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PUSH=1
FOLLOW_LOGS=0

for arg in "$@"; do
  case "$arg" in
    --no-push) PUSH=0 ;;
    --logs) FOLLOW_LOGS=1 ;;
    -h|--help)
      sed -n '2,14p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 1
      ;;
  esac
done

HOST="${DEPLOY_HOST:-root@37.27.240.1}"
REMOTE_DIR="${DEPLOY_DIR:-/root/budu}"

SSH=(ssh -o StrictHostKeyChecking=accept-new)

cd "$ROOT"

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Note: uncommitted local changes will not be deployed." >&2
fi

if [[ "$PUSH" -eq 1 ]]; then
  echo "==> git push"
  git push
fi

echo "==> $HOST:$REMOTE_DIR  git pull + docker compose"
"${SSH[@]}" "$HOST" "cd $(printf '%q' "$REMOTE_DIR") && ./scripts/redeploy.sh"

if [[ "$FOLLOW_LOGS" -eq 1 ]]; then
  echo "==> following logs (Ctrl-C to detach; container keeps running)"
  "${SSH[@]}" -t "$HOST" "cd $(printf '%q' "$REMOTE_DIR") && docker compose -f deploy/compose.yml logs -f bot"
fi
