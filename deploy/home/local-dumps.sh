# shellcheck shell=bash
# Age-based cleanup of the local pre-deploy dumps (#1032, docs/devops/home-server.md §백업).
# Sourced by auto-deploy.sh (after each dump) and backup.sh (daily, so a stopped deploy still cleans up).
#
#   scene_prune_predeploy_dumps <dir> <days>   delete pre-deploy-*.sql.gz in <dir> older than <days> days
#
# Only regular files named pre-deploy-*.sql.gz directly inside <dir> are ever deleted.
scene_prune_predeploy_dumps() {
  local dir="$1" days="$2"
  [[ -d "$dir" ]] || return 0
  [[ "$days" =~ ^[0-9]+$ ]] || { echo "scene_prune_predeploy_dumps: days must be a number: $days" >&2; return 1; }
  find "$dir" -maxdepth 1 -type f -name 'pre-deploy-*.sql.gz' -mtime +"$((days - 1))" -print0 | xargs -0 -r rm -f --
}
