#!/usr/bin/env bash
# Checks scene_prune_predeploy_dumps (#1032) in a temp dir with fake dumps. Run: bash deploy/home/test-local-dumps.sh
set -Eeuo pipefail
cd "$(dirname "$0")"
# shellcheck source=local-dumps.sh
source ./local-dumps.sh

dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT
mk() { touch -d "$2 days ago" "$dir/$1"; }

mk pre-deploy-20260101-000000-aaaaaaa.sql.gz 45   # old: deleted
mk pre-deploy-20260102-000000-bbbbbbb.sql.gz 30   # 30 days: deleted
mk pre-deploy-20260103-000000-ccccccc.sql.gz 29   # kept
mk pre-deploy-20260104-000000-ddddddd.sql.gz 1    # kept
mk scene-20260101-000000.sql.gz.age 90            # other backup: kept
mk pre-deploy-old.sql.gz.age 90                   # other pattern: kept
mk notes.txt 90                                   # kept
mkdir "$dir/pre-deploy-dir.sql.gz" && touch -d '90 days ago' "$dir/pre-deploy-dir.sql.gz"  # directory: kept
mkdir "$dir/sub" && touch -d '90 days ago' "$dir/sub/pre-deploy-nested.sql.gz"             # nested: kept

scene_prune_predeploy_dumps "$dir" 30
scene_prune_predeploy_dumps "$dir/missing" 30   # missing dir is fine
! scene_prune_predeploy_dumps "$dir" "x;rm" 2>/dev/null   # bad days is refused

fail=0
expect() { # expect gone|kept path
  if [[ "$1" == gone && -e "$dir/$2" ]] || [[ "$1" == kept && ! -e "$dir/$2" ]]; then echo "FAIL: $2 should be $1"; fail=1; fi
}
expect gone pre-deploy-20260101-000000-aaaaaaa.sql.gz
expect gone pre-deploy-20260102-000000-bbbbbbb.sql.gz
expect kept pre-deploy-20260103-000000-ccccccc.sql.gz
expect kept pre-deploy-20260104-000000-ddddddd.sql.gz
expect kept scene-20260101-000000.sql.gz.age
expect kept pre-deploy-old.sql.gz.age
expect kept notes.txt
expect kept pre-deploy-dir.sql.gz
expect kept sub/pre-deploy-nested.sql.gz
[[ "$fail" -eq 0 ]] && echo "ok: only pre-deploy-*.sql.gz older than 30 days were deleted"
exit "$fail"
