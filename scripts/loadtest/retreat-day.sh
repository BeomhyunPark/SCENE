#!/usr/bin/env bash
# Runs the retreat-day rehearsal of docs/devops/load-check.md on this machine and prints one summary:
# everyone signs up at once, everyone signs in at once, then five minutes of the day itself.
#
#   ./retreat-day.sh [people]     default 300, about 8 minutes
#
# Uses only the separate scene-loadtest stack and its own database, and removes both at the end.
# Needs docker and the scene-backend image that the app's compose file builds. Node runs in a container.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
PEOPLE="${1:-300}"
mkdir -p results

load() { docker run --rm --network host -u "$(id -u):$(id -g)" -v "$PWD:/w" -w /w node:22-alpine node "$@"; }

MONITOR=""
stop_monitor() {
  [[ -z "$MONITOR" ]] || kill "$MONITOR" 2>/dev/null || true
  MONITOR=""
}
cleanup() {
  stop_monitor
  docker compose down -v >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker image inspect scene-backend >/dev/null
docker compose up -d --wait
./monitor.sh results/all.csv &
MONITOR=$!

echo "== 1/4 seed"
load scene-load.mjs seed
echo "== 2/4 signup $PEOPLE at once"
load scene-load.mjs signup --count "$PEOPLE" --json results/signup.json
load scene-load.mjs publish
echo "== 3/4 login $PEOPLE at once"
load scene-load.mjs login --count "$PEOPLE" --json results/login.json
echo "== 4/4 day, 5 minutes"
load scene-load.mjs day --users "$PEOPLE" --desks 3 --duration "${LOADTEST_DAY_SECONDS:-300}" --json results/day.json
stop_monitor

echo "== CPU / memory"
load summarize.mjs results/all.csv
docker inspect -f 'backend OOMKilled={{.State.OOMKilled}} restarts={{.RestartCount}}' scene-loadtest-backend-1
echo "== DONE"
