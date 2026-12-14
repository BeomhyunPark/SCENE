#!/usr/bin/env bash
# Checks freeze.sh (#411) against a throwaway git repo. Run: bash deploy/home/test-freeze.sh
set -Eeuo pipefail
cd "$(dirname "$0")"
# shellcheck source=freeze.sh
source ./freeze.sh

repo="$(mktemp -d)"
trap 'rm -rf "$repo"' EXIT
g() { git -C "$repo" -c user.name=t -c user.email=t@t "$@"; }
commit() { g add -A && g commit -q --allow-empty -m "$1"; g rev-parse HEAD; }
g init -q
mkdir -p "$repo/deploy/home" "$repo/$SCENE_MIGRATION_PATH" "$repo/frontend"
base="$(commit base)"
echo a >"$repo/frontend/a"; code="$(commit code)"
echo "select 1;" >"$repo/$SCENE_MIGRATION_PATH/V99__x.sql"; db="$(commit db)"
printf 'db-from 2027-02-01\nall-from 2027-02-22\nuntil 2027-02-27\n' >"$repo/$SCENE_FREEZE_DATES_PATH"; dated="$(commit dated)"
urgent="$(commit $'urgent\n\nDeploy-During-Freeze: yes')"
echo x >"$repo/$SCENE_FREEZE_PATH"; manual="$(commit manual)"
g rm -q "$repo/$SCENE_FREEZE_PATH"; printf 'until 2027-02-27\n' >"$repo/$SCENE_FREEZE_DATES_PATH"; incomplete="$(commit incomplete)"
printf 'db-from 2027-2-1\nuntil 2027-02-27\n' >"$repo/$SCENE_FREEZE_DATES_PATH"; bad="$(commit bad)"

fail=0
held() { # held yes|no label current target today
  local got=no
  scene_freeze_reason "$repo" "$3" "$4" "$5" >/dev/null && got=yes
  [[ "$got" == "$1" ]] || { echo "FAIL: $2 (held=$got, want $1)"; fail=1; }
}
# freeze-dates on the target; base..dated has code+db, code..dated has db, db..dated has neither.
held no  "no freeze file"                  "$base" "$db"    2027-02-23
held no  "before db-from"                  "$base" "$dated" 2027-01-31
held yes "db change from db-from"          "$base" "$dated" 2027-02-01
held no  "no db change between dates"      "$db"   "$dated" 2027-02-10
held yes "everything from all-from"        "$db"   "$dated" 2027-02-22
held yes "last day"                        "$db"   "$dated" 2027-02-27
held no  "after until"                     "$base" "$dated" 2027-02-28
held no  "urgent trailer"                  "$base" "$urgent" 2027-02-23
held yes "manual FREEZE any day"           "$db"   "$manual" 2026-12-14
held yes "incomplete file holds"           "$db"   "$incomplete" 2026-12-14
held yes "bad date holds"                  "$db"   "$bad" 2026-12-14
scene_migrations_changed "$repo" "$code" "$db" || { echo "FAIL: migration change not seen"; fail=1; }
! scene_migrations_changed "$repo" "$base" "$code" || { echo "FAIL: code change seen as migration"; fail=1; }
[[ "$fail" -eq 0 ]] && echo "ok: freeze rules hold what they should"
exit "$fail"
