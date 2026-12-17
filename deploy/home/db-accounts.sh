#!/usr/bin/env bash
# DB accounts for looking at and fixing the production DB by hand (docs/devops/db-watch.md).
# Run on the home server, in WSL:
#   ./db-accounts.sh        create both accounts, or give both new passwords
#   ./db-accounts.sh ro     only scene_ro  (read only, for watching)
#   ./db-accounts.sh fix    only scene_fix (changes rows, for fixes during an event)
# Prints each new password once. Nothing is saved on this machine: keep them in DBeaver or a
# password manager. Running it again makes new passwords and the old ones stop working.
# No schema change: these are accounts and grants, not a Flyway migration.
set -Eeuo pipefail
cd "$(dirname "$0")"

case "${1:-all}" in
  all) which=(ro fix) ;;
  ro | fix) which=("$1") ;;
  *) echo "usage: $0 [ro|fix]" >&2; exit 2 ;;
esac

new_password() {
  # Letters and digits only, so the value needs no quoting in psql or DBeaver. No `tr </dev/urandom |
  # head`: under pipefail the SIGPIPE that stops tr would end this script.
  local pw
  pw="$(head -c 48 /dev/urandom | base64 -w0 | tr -d '+/=')"
  pw="${pw:0:32}"
  [[ ${#pw} -eq 32 ]] || { echo "password generation failed" >&2; return 1; }
  printf '%s' "$pw"
}

declare -A shown
for kind in "${which[@]}"; do
  pw="$(new_password)"
  # The password goes in on stdin, not on a command line that `ps` would show.
  {
    printf "\\set pw '%s'\n" "$pw"
    cat "db-account-$kind.sql"
  } | docker compose exec -T postgres psql -q -v ON_ERROR_STOP=1 -U scene -d scene -f -
  shown[$kind]="$pw"
done

echo
echo "비밀번호는 지금 한 번만 보여요. DBeaver에 저장하세요."
[[ -n "${shown[ro]:-}" ]] && echo "  보기   scene_ro   ${shown[ro]}"
[[ -n "${shown[fix]:-}" ]] && echo "  고치기 scene_fix  ${shown[fix]}"
echo "접속: scene-server:15432, DB scene (docs/devops/db-watch.md)"
