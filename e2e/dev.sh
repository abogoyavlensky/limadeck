#!/usr/bin/env bash
# Run a command in the Linux dev container (build, tests, real Lima under
# QEMU/KVM). The container is started once and reused; its home (Lima's
# instances and image cache) and the cargo target dir live in volumes.
#
#   e2e/dev.sh cargo test --workspace
#   e2e/dev.sh limactl list
#   e2e/dev.sh stop          # stop and remove the container (volumes stay)
set -euo pipefail
cd "$(dirname "$0")/.."

name=limadeck-dev
image=limadeck-dev:1

if [[ "${1:-}" == "stop" ]]; then
  docker rm -f "$name" >/dev/null 2>&1 || true
  exit 0
fi

if ! docker image inspect "$image" >/dev/null 2>&1; then
  docker build --build-arg UID="$(id -u)" -t "$image" -f e2e/Dockerfile e2e
fi

if [[ "$(docker inspect -f '{{.State.Running}}' "$name" 2>/dev/null)" != "true" ]]; then
  docker rm -f "$name" >/dev/null 2>&1 || true
  kvm_gid="$(stat -c %g /dev/kvm)"
  docker run -d --name "$name" \
    --device /dev/kvm --group-add "$kvm_gid" \
    --user "$(id -u):$(id -g)" \
    --shm-size 1g \
    -v "$PWD:/work" \
    -v limadeck-home:/home/dev \
    -v limadeck-cache:/cache \
    -e CARGO_TARGET_DIR=/cache/target \
    -e npm_config_cache=/cache/npm \
    "$image" sleep infinity >/dev/null
fi

if [[ $# -eq 0 ]]; then
  exec docker exec -it "$name" bash
fi
exec docker exec -i "$name" bash -lc "$*"
