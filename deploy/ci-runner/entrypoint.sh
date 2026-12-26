#!/usr/bin/env bash
# Inside the runner container: `register` (reads the token from stdin) or `run`.
set -Eeuo pipefail
cd /home/runner

case "${1:-run}" in
  register)
    IFS= read -r token
    exec sudo -u runner -H ./config.sh --unattended --replace \
      --url "$SCENE_CI_REPO_URL" --name "$SCENE_CI_NAME" --labels scene-ci --token "$token"
    ;;
  run)
    rm -f /var/run/docker.pid /run/docker/containerd/containerd.pid
    dockerd >/var/log/dockerd.log 2>&1 &
    for _ in $(seq 1 60); do
      docker info >/dev/null 2>&1 && break
      sleep 1
    done
    docker info >/dev/null 2>&1 || { tail -30 /var/log/dockerd.log >&2; exit 1; }
    # Old test databases and images must not fill this machine's disk.
    while sleep 86400; do
      docker container prune -f --filter until=12h
      docker volume prune -af
      docker image prune -af --filter until=168h
    done >/dev/null 2>&1 &
    exec sudo -u runner -H ./run.sh
    ;;
  *) exec "$@" ;;
esac
