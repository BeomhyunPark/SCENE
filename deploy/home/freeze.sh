# shellcheck shell=bash
# Deploy freeze rules (#411, docs/devops/home-server.md §10). Sourced by auto-deploy.sh.
#
#   scene_freeze_reason <repo> <current> <target> [today]
#       Prints why <target> must not be deployed now and returns 0, or prints nothing and returns 1.
#       <today> is YYYY-MM-DD (default: today in Asia/Seoul).
#   scene_migrations_changed <repo> <current> <target>
#       Returns 0 when the commits between them add, change or remove a Flyway migration.
#
# Two ways to freeze, both read from the commit about to be deployed, so both work from GitHub:
#   deploy/home/FREEZE        any content: nothing deploys while the file is on main.
#   deploy/home/freeze-dates  dated rules, merged ahead of time; they start and end by themselves:
#                               db-from  YYYY-MM-DD   from this day, commits that change the DB are held
#                               all-from YYYY-MM-DD   from this day, every commit is held
#                               until    YYYY-MM-DD   last held day (inclusive)
#                             A malformed file holds everything, so a typo never lets a deploy through.
# A commit whose message has the line "Deploy-During-Freeze: yes" is never held (the urgent fix).
SCENE_FREEZE_PATH=deploy/home/FREEZE
SCENE_FREEZE_DATES_PATH=deploy/home/freeze-dates
SCENE_MIGRATION_PATH=backend/src/main/resources/db/migration
SCENE_FREEZE_TRAILER='^Deploy-During-Freeze:[[:space:]]*yes[[:space:]]*$'

scene_migrations_changed() {
  ! git -C "$1" diff --quiet "$2" "$3" -- "$SCENE_MIGRATION_PATH"
}

scene_freeze_reason() {
  local repo="$1" current="$2" target="$3" today="${4:-$(TZ=Asia/Seoul date +%F)}"
  local dates key value db_from="" all_from="" until=""
  if git -C "$repo" log -1 --format=%B "$target" | grep -qiE "$SCENE_FREEZE_TRAILER"; then
    return 1
  fi
  if git -C "$repo" cat-file -e "$target:$SCENE_FREEZE_PATH" 2>/dev/null; then
    echo "$SCENE_FREEZE_PATH"
    return 0
  fi
  dates="$(git -C "$repo" show "$target:$SCENE_FREEZE_DATES_PATH" 2>/dev/null)" || return 1
  while read -r key value _; do
    [[ -z "$key" || "$key" == \#* ]] && continue
    if [[ ! "$value" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then
      echo "$SCENE_FREEZE_DATES_PATH: bad date '$value'"
      return 0
    fi
    case "$key" in
      db-from) db_from="$value" ;;
      all-from) all_from="$value" ;;
      until) until="$value" ;;
      *)
        echo "$SCENE_FREEZE_DATES_PATH: unknown line '$key'"
        return 0
        ;;
    esac
  done <<<"$dates"
  if [[ -z "$until" || (-z "$db_from" && -z "$all_from") ]]; then
    echo "$SCENE_FREEZE_DATES_PATH: needs until and db-from or all-from"
    return 0
  fi
  [[ "$today" > "$until" ]] && return 1
  if [[ -n "$all_from" && ! "$today" < "$all_from" ]]; then
    echo "all deploys frozen $all_from..$until"
    return 0
  fi
  if [[ -n "$db_from" && ! "$today" < "$db_from" ]] && scene_migrations_changed "$repo" "$current" "$target"; then
    echo "DB changes frozen $db_from..$until"
    return 0
  fi
  return 1
}
