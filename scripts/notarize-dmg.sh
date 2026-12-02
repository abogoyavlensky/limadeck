#!/usr/bin/env bash
# CI only (macOS): sign, notarize and staple the DMG that `tauri build`
# made (Tauri notarizes and staples the .app inside it, not the DMG).
#   bash scripts/notarize-dmg.sh path/to/LimaDeck_X.Y.Z_aarch64.dmg
set -euo pipefail
source "$(dirname "$0")/release-common.sh"

[[ $# -eq 1 && -f "$1" ]] || die "usage: notarize-dmg.sh DMG"
dmg="$1"
keychain="${RUNNER_TEMP:-/tmp}/limadeck-signing.keychain-db"
[[ -n "${APPLE_SIGNING_IDENTITY:-}" ]] || die "APPLE_SIGNING_IDENTITY is not set"

codesign --force --timestamp --sign "$APPLE_SIGNING_IDENTITY" "$dmg"
echo "==> Notarizing $(basename "$dmg")"
if ! out="$(xcrun notarytool submit "$dmg" --keychain-profile limadeck-notary --keychain "$keychain" --wait --output-format json)"; then
    echo "$out" >&2
    die "notarytool submit failed"
fi
status="$(printf '%s' "$out" | /usr/bin/python3 -c 'import json,sys; print(json.load(sys.stdin).get("status",""))')"
if [[ "$status" != "Accepted" ]]; then
    id="$(printf '%s' "$out" | /usr/bin/python3 -c 'import json,sys; print(json.load(sys.stdin).get("id",""))')"
    xcrun notarytool log "$id" --keychain-profile limadeck-notary --keychain "$keychain" >&2 || true
    die "notarization was not accepted (status: $status)"
fi
for attempt in 1 2 3; do
    if xcrun stapler staple "$dmg"; then
        exit 0
    fi
    echo "stapler failed (attempt $attempt of 3)" >&2
    sleep 15
done
die "could not staple the notarization ticket"
