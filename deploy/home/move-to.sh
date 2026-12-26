#!/usr/bin/env bash
# Moves production from this machine to a prepared server (docs/devops/cloud-server.md §4).
# Run on the OLD server, by hand:
#
#   move-to.sh ubuntu@<new server>
#
# 1. The new server checks out the same commit and builds it (the app keeps running here).
# 2. Cron here goes off, the tunnel and the app stop, one off-site backup runs.
# 3. .env, the rclone settings and the database go over ssh; every table's row count is compared.
# 4. The containers here are removed (the database volume stays) and the new server starts.
# If anything fails before step 4, the app and cron here start again. After it, nothing is undone
# by itself: the new server may already have registrations.
set -Eeuo pipefail
export PATH="$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

NEW="${1:?usage: move-to.sh ubuntu@<new server>}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
THERE="scene/deploy/home"
STATE_DIR="${SCENE_DEPLOY_STATE_DIR:-$HOME/.local/state/scene-deploy}"
CRON_COPY="$STATE_DIR/crontab-before-move"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=15)
cd "$HERE"
# shellcheck source=notify.sh
source ./notify.sh
SCENE_HOST="$(scene_env_value .env SCENE_HOST)"
: "${SCENE_HOST:?set SCENE_HOST in .env}"
mkdir -p "$STATE_DIR"

say() { printf '\n== %s %s\n' "$(date +%T)" "$*"; }
remote() { "${SSH[@]}" -n "$NEW" "cd $THERE && $1"; }

# "table|rows" for every table. The same text on both sides means the same rows arrived.
COUNTS_SQL="SELECT table_name, (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM public.%I', table_name), false, true, '')))[1] FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1"

STAGE=before-stop
# shellcheck disable=SC2317,SC2329 # called from the EXIT trap
on_exit() {
  local status=$?
  [[ "$status" -eq 0 ]] && return
  case "$STAGE" in
    before-stop)
      say "FAILED (exit $status). Nothing was stopped. The app still runs here."
      ;;
    stopped)
      say "FAILED (exit $status). Starting the app here again."
      # Never leave a second tunnel behind.
      remote "docker compose stop cloudflared backend web" >/dev/null 2>&1 || true
      crontab "$CRON_COPY" || say "Could not restore cron. Run: crontab $CRON_COPY"
      if docker compose up -d --wait; then
        say "The app runs here as before. Send the lines above to Claude."
      else
        say "COULD NOT START IT. Run: cd $HERE && docker compose up -d"
      fi
      ;;
    moved)
      say "FAILED (exit $status) after the data moved. Do NOT start the app here. Send the lines above to Claude."
      ;;
  esac
}
trap on_exit EXIT

say "1/7 checking"
commit="$(git rev-parse HEAD)"
remote "grep -qx 'CLOUDFLARE_TUNNEL_TOKEN=rehearsal' .env" || {
  echo "The new server's .env is not the rehearsal one. Is it already in use?" >&2
  exit 1
}
if remote "docker volume inspect scene_pg-data" >/dev/null 2>&1; then
  echo "The new server still has a database (scene_pg-data). Remove the rehearsal one first (cloud-server.md §3)." >&2
  exit 1
fi
crontab -l >"$CRON_COPY"
[[ -f "$HOME/.config/rclone/rclone.conf" ]]
# No automatic deploy may run during the move.
exec 9>"$STATE_DIR/lock"
flock -w 900 9

say "2/7 building ${commit:0:7} on the new server (the app still runs here)"
remote "git fetch -q origin main && git merge -q --ff-only $commit && test \"\$(git rev-parse HEAD)\" = $commit && docker compose pull -q postgres cloudflared && docker compose build -q"

say "3/7 stopping the app here"
STAGE=stopped
sed -E '/# scene-(auto-deploy|backup|boot-check)$/d' "$CRON_COPY" | crontab -
docker compose stop cloudflared web backend

say "4/7 off-site backup"
./backup.sh

say "5/7 copying settings and data"
"${SSH[@]}" "$NEW" "umask 077 && cat > $THERE/.env.new && mv $THERE/.env.new $THERE/.env" <.env
"${SSH[@]}" "$NEW" "umask 077 && mkdir -p .config/rclone && cat > .config/rclone/rclone.conf" <"$HOME/.config/rclone/rclone.conf"
remote "docker compose up -d --wait postgres"
docker compose exec -T postgres pg_dump -U scene -d scene --no-owner --no-privileges \
  | "${SSH[@]}" "$NEW" "cd $THERE && docker compose exec -T postgres psql -U scene -d scene -q -v ON_ERROR_STOP=1 --single-transaction >/dev/null"

say "6/7 comparing row counts"
here="$(docker compose exec -T postgres psql -U scene -d scene -At <<<"$COUNTS_SQL")"
there="$("${SSH[@]}" "$NEW" "cd $THERE && docker compose exec -T postgres psql -U scene -d scene -At" <<<"$COUNTS_SQL")"
if [[ -z "$here" || "$here" != "$there" ]]; then
  diff <(echo "$here") <(echo "$there") || true
  exit 1
fi
echo "$(wc -l <<<"$here") tables, all row counts equal"

say "7/7 starting on the new server"
# Containers that do not exist cannot come back after a reboot. The volume stays (no -v).
docker compose down
STAGE=moved
remote "docker compose up -d --wait"
for try in 1 2 3 4 5 6 7 8 9 10 11 12; do
  page="$(curl -sS -o /dev/null -m 20 -w '%{http_code}' "https://$SCENE_HOST/" 2>/dev/null || true)"
  api="$(curl -sS -o /dev/null -m 20 -w '%{http_code}' "https://$SCENE_HOST/api/v1/operator/me" 2>/dev/null || true)"
  echo "try $try: / $page, /api/v1/operator/me $api"
  if [[ "$page" == 200 && "$api" == 401 ]]; then
    remote "./setup-server.sh --cron" >/dev/null
    say "DONE. $SCENE_HOST now runs on $NEW. Keep this machine's data until Claude says to delete it."
    exit 0
  fi
  sleep 10
done
echo "The public address does not answer yet." >&2
exit 1
