#!/usr/bin/env bash
# Prepares a fresh Ubuntu 24.04 cloud server for SCENE (docs/devops/cloud-server.md).
# Safe to run again: every step checks what is already there.
#
#   setup-server.sh           install packages, swap, time zone, security updates, ~/scene
#   setup-server.sh --cron    move day only: register auto-deploy, backup and boot-check in cron
#
# It never starts SCENE. Two servers with the same tunnel token would split registrations between
# two databases, so starting it is a deliberate step in the document.
set -Eeuo pipefail

REPO_URL="${SCENE_REPO_URL:-https://github.com/BeomhyunPark/SCENE.git}"
REPO_DIR="$HOME/scene"
STATE_DIR="$HOME/.local/state/scene-deploy"
SWAP_FILE="${SCENE_SWAP_FILE:-/swapfile}"
SWAP_SIZE="${SCENE_SWAP_SIZE:-4G}"

say() { printf '\n== %s\n' "$*"; }

install_packages() {
  say "패키지 설치"
  sudo apt-get update -q
  # Everything comes from Ubuntu, so unattended-upgrades keeps it patched.
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -q \
    docker.io docker-compose-v2 docker-buildx age rclone gh git curl cron unattended-upgrades
  sudo systemctl enable --now docker cron
  sudo usermod -aG docker "$(id -un)"
}

enable_security_updates() {
  say "자동 보안 업데이트"
  printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' \
    | sudo tee /etc/apt/apt.conf.d/20auto-upgrades >/dev/null
}

# Images are built on this server. 4 GB of memory alone is tight while the app is also running.
add_swap() {
  say "스왑 $SWAP_SIZE"
  if [[ ! -f "$SWAP_FILE" ]]; then
    sudo fallocate -l "$SWAP_SIZE" "$SWAP_FILE"
    sudo chmod 600 "$SWAP_FILE"
    sudo mkswap "$SWAP_FILE" >/dev/null
  fi
  if ! swapon --show=NAME --noheadings | grep -qx "$SWAP_FILE"; then
    sudo swapon "$SWAP_FILE"
  fi
  if ! grep -q "^$SWAP_FILE " /etc/fstab; then
    echo "$SWAP_FILE none swap sw 0 0" | sudo tee -a /etc/fstab >/dev/null
  fi
}

clone_repo() {
  say "운영 사본 $REPO_DIR"
  if [[ -d "$REPO_DIR/.git" ]]; then
    echo "이미 있습니다."
  else
    git clone -q "$REPO_URL" "$REPO_DIR"
  fi
  mkdir -p "$STATE_DIR"
  if [[ ! -f "$REPO_DIR/deploy/home/.env" ]]; then
    (umask 077 && cp "$REPO_DIR/deploy/home/.env.example" "$REPO_DIR/deploy/home/.env")
  fi
}

register_cron() {
  local home_dir="$REPO_DIR/deploy/home"
  if [[ ! -d "$home_dir" ]]; then
    echo "$home_dir 가 없습니다. 먼저 옵션 없이 실행하세요." >&2
    exit 1
  fi
  mkdir -p "$STATE_DIR"
  {
    crontab -l 2>/dev/null | grep -Ev '# scene-(auto-deploy|backup|boot-check)$' || true
    echo "*/5 * * * * $home_dir/auto-deploy.sh >> $STATE_DIR/auto-deploy.log 2>&1 # scene-auto-deploy"
    echo "30 3 * * * $home_dir/backup.sh >> $STATE_DIR/backup.log 2>&1 # scene-backup"
    echo "@reboot sleep 60 && $home_dir/boot-check.sh >> $STATE_DIR/boot-check.log 2>&1 # scene-boot-check"
  } | crontab -
  crontab -l
}

case "${1:-}" in
  "")
    install_packages
    enable_security_updates
    sudo timedatectl set-timezone Asia/Seoul
    add_swap
    clone_repo
    say "끝. 로그아웃했다가 다시 들어온 뒤 docs/devops/cloud-server.md 3절로 갑니다."
    ;;
  --cron) register_cron ;;
  *)
    echo "usage: $0 [--cron]" >&2
    exit 2
    ;;
esac
