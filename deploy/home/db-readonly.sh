#!/usr/bin/env bash
# Create the read-only DB account scene_ro, or give it a new password (docs/devops/db-watch.md).
# Run on the home server, in WSL:  ./db-readonly.sh
# Prints the new password once. It is not saved anywhere on this machine: keep it in DBeaver or
# a password manager. Running it again makes a new password and the old one stops working.
set -Eeuo pipefail
cd "$(dirname "$0")"

# Letters and digits only, so the value needs no quoting in psql or DBeaver. No `tr </dev/urandom |
# head`: under pipefail the SIGPIPE that stops tr would end this script.
pw="$(head -c 48 /dev/urandom | base64 -w0 | tr -d '+/=')"
pw="${pw:0:32}"
[[ ${#pw} -eq 32 ]] || { echo "password generation failed" >&2; exit 1; }

# The password goes in on stdin, not on a command line that `ps` would show.
{
  printf "\\set pw '%s'\n" "$pw"
  cat db-readonly.sql
} | docker compose exec -T postgres psql -q -v ON_ERROR_STOP=1 -U scene -d scene -f -

cat <<EOF

scene_ro 계정 준비 완료. 비밀번호는 지금 한 번만 보여요:

  $pw

DBeaver 접속: localhost:15432 / DB scene / 사용자 scene_ro (docs/devops/db-watch.md)
EOF
