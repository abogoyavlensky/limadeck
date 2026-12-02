#!/usr/bin/env bash
# macOS: check a release DMG as a user gets it: Gatekeeper accepts the DMG
# and the app inside, both carry stapled tickets, and the app is signed by
# the expected bundle ID for Apple silicon with the hardened runtime.
#   bash scripts/verify-macos.sh LimaDeck_X.Y.Z_aarch64.dmg [--unsigned]
set -euo pipefail
source "$(dirname "$0")/release-common.sh"

dmg="${1:-}"
[[ -f "$dmg" ]] || die "usage: verify-macos.sh DMG [--unsigned]"
unsigned="${2:-}"
mnt="$(mktemp -d)"
trap 'hdiutil detach "$mnt" -quiet 2>/dev/null || true; rm -rf "$mnt"' EXIT
hdiutil attach "$dmg" -nobrowse -readonly -mountpoint "$mnt" -quiet
app="$mnt/$APP_NAME.app"
[[ -d "$app" ]] || die "no $APP_NAME.app in the DMG"
[[ -L "$mnt/Applications" ]] || die "no Applications link in the DMG"

plist="$app/Contents/Info.plist"
[[ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$plist")" == "$BUNDLE_ID" ]] || die "wrong bundle ID"
[[ "$(/usr/libexec/PlistBuddy -c 'Print :LSMinimumSystemVersion' "$plist")" == "$MACOS_MIN" ]] || die "wrong minimum macOS"
lipo -archs "$app/Contents/MacOS/limadeck" | grep -qw arm64 || die "the executable is not arm64"
echo "  ok: bundle ID, minimum macOS $MACOS_MIN, arm64"

if [[ "$unsigned" == "--unsigned" ]]; then
    echo "Unsigned build checked (structure only)."
    exit 0
fi
codesign --verify --deep --strict "$app" || die "the app's signature does not verify"
codesign -dvv "$app" 2>&1 | grep -q "flags=.*runtime" || die "the app is not signed with the hardened runtime"
spctl --assess --type execute -vv "$app" || die "Gatekeeper rejects the app"
xcrun stapler validate "$app" || die "the app has no stapled ticket"
spctl --assess --type open --context context:primary-signature -vv "$dmg" || die "Gatekeeper rejects the DMG"
xcrun stapler validate "$dmg" || die "the DMG has no stapled ticket"
echo "Release DMG checked: signed, notarized, stapled."
