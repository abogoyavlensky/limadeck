#!/usr/bin/env bash
# End-to-end tests: the real LimaDeck binary under Xvfb, driven through
# tauri-driver + WebKitWebDriver, against real limactl (QEMU/KVM).
# Run inside the dev container:  e2e/dev.sh e2e/app/run.sh
# Builds the app first unless SKIP_BUILD=1.
set -euo pipefail
cd "$(dirname "$0")/../.."

export LIMADECK_BIN="${LIMADECK_BIN:-${CARGO_TARGET_DIR:-target}/debug/limadeck}"
# A short LIMA_HOME (unix socket paths are length-limited) of its own, so the
# tests never touch other instances.
export LIMA_HOME="${E2E_LIMA_HOME:-$HOME/.lima-e2e}"
export LIMADECK_UPDATES=off
export NO_AT_BRIDGE=1

if [[ "${SKIP_BUILD:-}" != "1" ]]; then
  npm run build
  cargo build -p limadeck --features custom-protocol
fi

mkdir -p "$LIMA_HOME"
Xvfb :99 -screen 0 1400x900x24 -nolisten tcp >/tmp/xvfb.log 2>&1 &
xvfb=$!
export DISPLAY=:99
trap 'kill $xvfb 2>/dev/null || true; pkill -f tauri-driver 2>/dev/null || true' EXIT
sleep 1

# WebKitWebDriver clicks at CSS px without the webview's zoom, so under the
# app's default 125% every click lands short. Each suite starts at 100%; the
# zoom test checks 125% and 150% with the keyboard and comes back to 100%.
seed_settings() {
  local dir="${XDG_CONFIG_HOME:-$HOME/.config}/io.github.abogoyavlensky.limadeck"
  mkdir -p "$dir"
  echo '{ "zoom": 1.0 }' >"$dir/settings.json"
}

# One run per environment: real Lima, then no Lima at all.
run_suite() {
  local file=$1; shift
  seed_settings
  env "$@" tauri-driver --port 4444 >/tmp/tauri-driver.log 2>&1 &
  local driver=$!
  sleep 1
  local rc=0
  dbus-run-session -- node --test --test-concurrency=1 "$file" || rc=$?
  kill $driver 2>/dev/null || true
  wait $driver 2>/dev/null || true
  return $rc
}

rc=0
run_suite e2e/app/lima.test.mjs || rc=$?
run_suite e2e/app/no-lima.test.mjs LIMACTL=/nonexistent/limactl || rc=$?
exit $rc
