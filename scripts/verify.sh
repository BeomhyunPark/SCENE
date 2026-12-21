#!/usr/bin/env bash
# SCENE local verification: the same checks as .github/workflows/ci.yml and docs-ci.yml,
# run on a laptop or a cloud session before pushing, so failures show up before CI does.
#
#   scripts/verify.sh              # checks for what changed since origin/main (+ uncommitted files);
#                                  # vitest runs only the tests the changed files reach, CI runs them all
#   scripts/verify.sh --all        # every check and every test, whatever changed
#   scripts/verify.sh --e2e        # also the browser flow (needs Docker)
#   scripts/verify.sh --only frontend,docs
#   scripts/verify.sh --base origin/main --summary-file /tmp/verify.md
#
# The last block it prints is the summary to paste into the PR body (docs/project-management.md).
# Exit code: 0 when nothing failed (skips allowed), 1 when a check failed, 2 on bad arguments.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || exit 2

BASE=origin/main
ALL=false
E2E=false
ONLY=""
SUMMARY_FILE=""

usage() { sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'; }

while (($#)); do
  case "$1" in
    --all) ALL=true ;;
    --e2e) E2E=true ;;
    --base) BASE="${2:?--base needs a ref}"; shift ;;
    --only) ONLY="${2:?--only needs frontend,backend,docs}"; shift ;;
    --summary-file) SUMMARY_FILE="${2:?--summary-file needs a path}"; shift ;;
    -h | --help) usage; exit 0 ;;
    *) echo "unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

LOG_DIR="$(mktemp -d "${TMPDIR:-/tmp}/scene-verify.XXXXXX")"
ROWS=()     # "name|result|seconds|note"
LAST_LOG=""
FAILED=0
SKIPPED=0
PASSED=0

have() { command -v "$1" >/dev/null 2>&1; }
docker_ok() { have docker && docker info >/dev/null 2>&1; }

record() { # name result seconds note
  ROWS+=("$1|$2|$3|$4")
  case "$2" in
    통과) PASSED=$((PASSED + 1)) ;;
    실패) FAILED=$((FAILED + 1)) ;;
    *) SKIPPED=$((SKIPPED + 1)) ;;
  esac
}

skip() { # name reason
  printf '\n=== %s: 건너뜀 — %s\n' "$1" "$2"
  record "$1" 건너뜀 - "$2"
}

# run NAME DIR CMD... — runs one check, keeps its log, prints the tail on failure.
run() {
  local name="$1" dir="$2" log start secs
  shift 2
  log="$LOG_DIR/$(tr ' /:()' '_____' <<<"$name").log"
  printf '\n=== %s  (%s: %s)\n' "$name" "$dir" "$*"
  start=$(date +%s)
  if (cd "$ROOT/$dir" && "$@") >"$log" 2>&1; then
    secs=$(($(date +%s) - start))
    echo "    통과 (${secs}s)"
    record "$name" 통과 "$secs" ""
    return 0
  fi
  secs=$(($(date +%s) - start))
  echo "    실패 (${secs}s) — 마지막 40줄, 전체: $log"
  tail -n 40 "$log" | sed 's/^/    | /'
  record "$name" 실패 "$secs" "로그 $log"
  LAST_LOG="$log"
  return 1
}

# Gradle needs a Java 25 (Temurin) toolchain. Without one the build cannot start: that is this machine,
# not the code, so the row becomes a skip instead of a failure.
gradle_run() {
  local name="$1"
  run "$@" && return 0
  if grep -q 'Cannot find a Java installation on your machine' "$LAST_LOG"; then
    unset 'ROWS[${#ROWS[@]}-1]'
    FAILED=$((FAILED - 1))
    echo "    → 이 기기에 Java 25(Temurin)가 없어 실행하지 못했습니다. 실패가 아니라 건너뜀으로 적습니다."
    record "$name" 건너뜀 - "Java 25(Temurin) 없음 — 실행 못 함"
  fi
  return 1
}

# ---------------------------------------------------------------- what changed
CHANGED=""
BASE_SHA=""
if [[ "$ALL" == false && -z "$ONLY" ]]; then
  if BASE_SHA="$(git merge-base "$BASE" HEAD 2>/dev/null)"; then
    CHANGED="$( {
      git diff --name-only "$BASE_SHA" HEAD
      git diff --name-only HEAD # staged + unstaged
      git ls-files --others --exclude-standard
    } | sort -u)"
  else
    echo "기준 $BASE을(를) 찾지 못해 전부 검사합니다 (git fetch origin main 후 다시 하면 바뀐 것만 검사)."
    ALL=true
  fi
fi

changed() { grep -Eq "$1" <<<"$CHANGED"; }

DO_FRONTEND=false DO_BACKEND=false DO_DOCS=true
if [[ -n "$ONLY" ]]; then
  DO_DOCS=false
  [[ ",$ONLY," == *,frontend,* ]] && DO_FRONTEND=true
  [[ ",$ONLY," == *,backend,* ]] && DO_BACKEND=true
  [[ ",$ONLY," == *,docs,* ]] && DO_DOCS=true
elif [[ "$ALL" == true ]] || changed '^(scripts/verify\.sh|\.github/workflows/ci\.yml)$'; then
  DO_FRONTEND=true DO_BACKEND=true
else
  changed '^frontend/' && DO_FRONTEND=true
  changed '^backend/' && DO_BACKEND=true
fi
# docs-check takes seconds and also catches links broken by code moves, so it always runs (like main).

# ---------------------------------------------------------------- docs (docs-ci.yml)
docs_figma() {
  shopt -s globstar nullglob
  local f fail=0 tmp
  tmp="$LOG_DIR/wrapped.js"
  for f in docs/**/*.figma.js; do
    { echo "(async()=>{"; cat "$f"; echo; echo "});"; } >"$tmp"
    if node --check "$tmp"; then echo "ok   $f"; else echo "FAIL $f"; fail=1; fi
  done
  return $fail
}

if [[ "$DO_DOCS" == true ]]; then
  run "docs: check_docs.py" . python3 scripts/check_docs.py
  if have node; then run "docs: figma.js 문법" . docs_figma; else skip "docs: figma.js 문법" "node 없음"; fi
else
  skip "docs" "--only에 없음"
fi

# ---------------------------------------------------------------- frontend (ci.yml frontend)
if [[ "$DO_FRONTEND" == true ]]; then
  if ! have pnpm; then
    skip "frontend" "pnpm 없음 (corepack enable 후 다시)"
  elif run "frontend: install" frontend pnpm install --frozen-lockfile; then
    run "frontend: typecheck" frontend pnpm run typecheck
    run "frontend: lint" frontend pnpm run lint
    # CI runs every test in 4 shards in about a minute. Here, on a few cores, all of them take about
    # 4 minutes, so by default only the tests the changed files reach run (vitest follows imports, and
    # a change to the config or setup runs them all). --all and --only run every test.
    if [[ "$ALL" == false && -z "$ONLY" && -n "$BASE_SHA" ]]; then
      run "frontend: test (vitest, 바뀐 곳 관련)" frontend pnpm exec vitest run --changed "$BASE_SHA" --passWithNoTests
    else
      run "frontend: test (vitest 전체)" frontend pnpm run test
    fi
    run "frontend: build" frontend pnpm run build
  fi
else
  skip "frontend" "$([[ -n "$ONLY" ]] && echo "--only에 없음" || echo "frontend/ 변경 없음")"
fi

# ---------------------------------------------------------------- backend (ci.yml backend)
# Formatting is fixed first instead of only checked, so a push never fails CI on Spotless alone.
spotless_apply() {
  local before after
  before="$(git -C "$ROOT" status --porcelain -- backend)"
  ./gradlew --no-daemon spotlessApply || return 1
  after="$(git -C "$ROOT" status --porcelain -- backend)"
  if [[ "$before" != "$after" ]]; then
    echo "포맷을 맞춘 파일 (커밋에 넣으세요):"
    git -C "$ROOT" status --porcelain -- backend
  fi
}

if [[ "$DO_BACKEND" == true ]]; then
  gradle_run "backend: 포맷 맞추기 (spotlessApply)" backend spotless_apply
  if docker_ok; then
    gradle_run "backend: ./gradlew check" backend ./gradlew --no-daemon check
  else
    echo
    echo "=== backend: Docker가 없어 ./gradlew check(Testcontainers 테스트)를 건너뜁니다."
    echo "    대신 포맷(Spotless)과 컴파일만 확인합니다. 테스트는 Docker가 있는 곳에서 돌려야 합니다."
    record "backend: 테스트 (./gradlew check)" 건너뜀 - "Docker 없음 — Testcontainers 테스트 못 돌림"
    gradle_run "backend: spotlessCheck + 컴파일" backend ./gradlew --no-daemon spotlessCheck testClasses
  fi
else
  skip "backend" "$([[ -n "$ONLY" ]] && echo "--only에 없음" || echo "backend/ 변경 없음")"
fi

# ---------------------------------------------------------------- e2e (ci.yml e2e, opt-in)
e2e_flow() {
  local jar code i rc=1 pids=()
  cleanup_e2e() {
    ((${#pids[@]})) && kill "${pids[@]}" 2>/dev/null
    docker compose -f "$ROOT/backend/compose.yaml" down >/dev/null 2>&1
  }
  trap cleanup_e2e RETURN
  docker compose -f "$ROOT/backend/compose.yaml" up -d --wait || return 1
  (cd "$ROOT/backend" && ./gradlew --no-daemon bootJar) || return 1
  (cd "$ROOT/frontend" && pnpm install --frozen-lockfile && pnpm run build) || return 1
  (cd "$ROOT/e2e" && pnpm install --frozen-lockfile && pnpm run typecheck &&
    pnpm exec playwright install chromium) || return 1
  jar=$(ls "$ROOT"/backend/build/libs/*.jar | grep -v -- '-plain' | head -1)
  java -jar "$jar" --spring.profiles.active=local >"$LOG_DIR/e2e-backend.log" 2>&1 &
  pids+=($!)
  (cd "$ROOT/frontend" && exec pnpm exec vite preview --port 4173 --strictPort) >"$LOG_DIR/e2e-preview.log" 2>&1 &
  pids+=($!)
  for i in $(seq 1 90); do
    code=$(curl -s -o /dev/null -w '%{http_code}' http://localhost:4173/api/v1/operator/me || true)
    [[ "$code" == 401 ]] && break
    sleep 1
  done
  [[ "$code" == 401 ]] || { echo "backend 또는 preview가 뜨지 않음"; tail -50 "$LOG_DIR/e2e-backend.log"; return 1; }
  (cd "$ROOT/e2e" && pnpm exec playwright test --trace off) && rc=0
  return $rc
}

if [[ "$E2E" == true ]]; then
  if docker_ok; then run "e2e: 브라우저 흐름" . e2e_flow; else skip "e2e" "Docker 없음"; fi
else
  skip "e2e" "선택 (--e2e로 실행)"
fi

# ---------------------------------------------------------------- summary
if ((FAILED)); then VERDICT="실패"; else VERDICT="통과"; fi
DIRTY=""
[[ -n "$(git status --porcelain)" ]] && DIRTY=" (커밋 안 된 변경 포함)"
java_v="$( (java -version 2>&1 | grep -m1 -E 'version') | sed -E 's/.*version "([^"]+)".*/\1/' )"
summary() {
  echo "### 로컬 검증 (scripts/verify.sh)"
  echo
  echo "- 결과: **$VERDICT** — 통과 $PASSED · 건너뜀 $SKIPPED · 실패 $FAILED"
  echo "- 커밋: \`$(git rev-parse --short HEAD)\`$DIRTY, 기준 \`$BASE\`${BASE_SHA:+ (\`${BASE_SHA:0:7}\`)}$([[ "$ALL" == true ]] && echo ", --all")$([[ -n "$ONLY" ]] && echo ", --only $ONLY")"
  echo "- 환경: node $(node -v 2>/dev/null || echo 없음) · pnpm $(pnpm -v 2>/dev/null || echo 없음) · java ${java_v:-없음} · docker $(docker_ok && echo 있음 || echo 없음) · $(date '+%Y-%m-%d %H:%M %Z')"
  echo
  echo "| 검사 | 결과 | 시간 | 메모 |"
  echo "|---|---|---|---|"
  local row name result secs note
  for row in "${ROWS[@]}"; do
    IFS='|' read -r name result secs note <<<"$row"
    [[ "$secs" != - ]] && secs="${secs}s"
    echo "| $name | $result | $secs | $note |"
  done
}

echo
echo "------------------------------------------------------------ PR 본문에 붙일 요약"
summary | tee ${SUMMARY_FILE:+"$SUMMARY_FILE"}
echo "------------------------------------------------------------"
((FAILED)) && exit 1
exit 0
