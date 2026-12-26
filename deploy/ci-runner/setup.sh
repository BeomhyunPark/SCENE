#!/usr/bin/env bash
# Runs SCENE's CI on this machine (docs/devops/ci-runner.md). Not for the production server.
# ONLY while the repository is private: on a public one, anyone's pull request could run code here.
#
#   setup.sh            build the image, register, start (asks for the registration token)
#   setup.sh --status   show the runners
#   setup.sh --remove   stop them and delete their data
#
# Each runner is one container with its own Docker, files and ports, so CI never meets the other
# apps on this machine. SCENE_CI_RUNNERS sets how many (default: 1, or 2 with 12 GB of memory or more).
set -Eeuo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="BeomhyunPark/SCENE"
IMAGE=scene-ci-runner
MAX=4

mem_gb="$(awk '/^MemTotal/ { printf "%d", $2 / 1048576 + 0.5 }' /proc/meminfo)"
cpus="$(nproc)"
runners="${SCENE_CI_RUNNERS:-$((mem_gb >= 12 ? 2 : 1))}"

remove_all() {
  local i
  for i in $(seq 1 "$MAX"); do
    docker rm -f "scene-ci-$i" >/dev/null 2>&1 || true
    docker volume rm "scene-ci-$i-home" "scene-ci-$i-docker" >/dev/null 2>&1 || true
  done
}

case "${1:-}" in
  "") ;;
  --status)
    docker ps -a --filter "name=^scene-ci-" --format '{{.Names}}  {{.Status}}'
    docker stats --no-stream --format '{{.Name}}  CPU {{.CPUPerc}}  {{.MemUsage}}' | grep '^scene-ci-' || true
    exit 0
    ;;
  --remove)
    remove_all
    echo "지웠습니다. GitHub의 Settings > Actions > Runners에서도 지우세요."
    exit 0
    ;;
  *)
    echo "usage: $0 [--status | --remove]" >&2
    exit 2
    ;;
esac

if ((runners < 1 || runners > MAX)); then
  echo "SCENE_CI_RUNNERS: 1-$MAX" >&2
  exit 2
fi
# The production server must keep its memory for the app.
if docker ps --format '{{.Names}}' | grep -q '^scene-web-1$'; then
  echo "이 컴퓨터에서 SCENE 앱이 돌고 있습니다. 운영 서버에는 설치하지 않습니다." >&2
  exit 1
fi
# A repository that opens without signing in is public.
visible="$(curl -sS -o /dev/null -m 20 -w '%{http_code}' "https://github.com/$REPO")"
if [[ "$visible" != 404 ]]; then
  echo "저장소가 아직 Public입니다(응답 $visible). Private으로 바꾼 뒤 다시 실행하세요." >&2
  exit 1
fi

echo "이 컴퓨터: $(uname -m), CPU $cpus개, 메모리 ${mem_gb}GB, 디스크 여유 $(df -h --output=avail / | tail -1 | tr -d ' ')"
echo "검사 자리: $runners개"
docker build -q -t "$IMAGE" "$HERE" >/dev/null
echo "이미지 준비 끝"

read -rsp "GitHub에서 복사한 토큰을 붙여넣고 Enter: " token
echo
[[ -n "$token" ]]

remove_all
for i in $(seq 1 "$runners"); do
  name="scene-ci-$i"
  printf '%s\n' "$token" | docker run --rm -i -v "$name-home:/home/runner" \
    -e SCENE_CI_REPO_URL="https://github.com/$REPO" -e SCENE_CI_NAME="$(hostname)-$i" "$IMAGE" register
  # privileged: Docker inside the container. cpu-shares: the other apps here go first when it is busy.
  docker run -d --init --name "$name" --restart unless-stopped --privileged --cpu-shares 256 \
    --shm-size 1g -v "$name-home:/home/runner" -v "$name-docker:/var/lib/docker" "$IMAGE" >/dev/null
done
unset token
sleep 10
"$0" --status
echo "끝. GitHub의 Settings > Actions > Runners에 Idle로 보이면 성공입니다."
