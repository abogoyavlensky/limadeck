#!/usr/bin/env bash
# After `tauri build` on macOS: gather the release files into DIR with their
# release names, write latest.json and checksums.txt.
#   bash scripts/collect-release.sh VERSION BUNDLE_DIR DIR
# BUNDLE_DIR is target/release/bundle (or the per-target equivalent).
set -euo pipefail
source "$(dirname "$0")/release-common.sh"

[[ $# -eq 3 ]] || die "usage: collect-release.sh VERSION BUNDLE_DIR DIR"
version="$1"
bundle="$2"
out="$3"
valid_version "$version" || die "VERSION must be MAJOR.MINOR.PATCH, got '$version'"

dmg_src="$bundle/dmg/$(dmg_name "$version")"
tar_src="$bundle/macos/$APP_NAME.app.tar.gz"
[[ -f "$dmg_src" ]] || die "no DMG at $dmg_src"
[[ -f "$tar_src" && -f "$tar_src.sig" ]] || die "no signed updater archive at $tar_src (is TAURI_SIGNING_PRIVATE_KEY set?)"

mkdir -p "$out"
cp "$dmg_src" "$out/$(dmg_name "$version")"
cp "$tar_src" "$out/$(updater_name "$version")"
cp "$tar_src.sig" "$out/$(updater_name "$version").sig"
bash "$(dirname "$0")/latest-json.sh" "$version" "$out/$(updater_name "$version").sig" "${RELEASE_NOTES:-}" >"$out/latest.json"
(
    cd "$out"
    for f in "$(dmg_name "$version")" "$(updater_name "$version")"; do
        echo "$(sha256 "$f")  $f"
    done >checksums.txt
)
echo "Collected the release files in $out:"
ls -1 "$out"
