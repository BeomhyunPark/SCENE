#!/usr/bin/env bash
# Samples the load-test stack every 2 s while a run goes (J6, #594):
# CPU and memory per container (docker stats) and PostgreSQL connections by state.
#   ./monitor.sh results/day.csv &   … run …   kill %1
# Columns: time, backend_cpu%, backend_mem, postgres_cpu%, postgres_mem, web_cpu%, db_conn_total, db_conn_active
set -euo pipefail
out=${1:-monitor.csv}
project=${LOADTEST_PROJECT:-scene-loadtest}
cd "$(dirname "$0")"
mkdir -p "$(dirname "$out")"
echo "time,backend_cpu,backend_mem,postgres_cpu,postgres_mem,web_cpu,db_conn_total,db_conn_active" > "$out"
while true; do
  stats=$(docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}}' \
    "$project-backend-1" "$project-postgres-1" "$project-web-1" 2>/dev/null)
  get() { awk -v n="$project-$1-1" -v f="$2" '$1==n {print $f}' <<<"$stats" | tr -d '%'; }
  conns=$(docker compose -p "$project" exec -T postgres psql -U scene -d scene -Atc \
    "select count(*), count(*) filter (where state='active') from pg_stat_activity where datname='scene' and pid<>pg_backend_pid()" 2>/dev/null | tr '|' ',')
  echo "$(date +%T),$(get backend 2),$(get backend 3),$(get postgres 2),$(get postgres 3),$(get web 2),${conns:-,}" >> "$out"
  sleep 2
done
