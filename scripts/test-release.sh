#!/usr/bin/env bash
# Tests for the release scripts, with stand-ins for `gh` and the Homebrew
# tap (a local bare repository). Runs anywhere bash and git run.
#   bash scripts/test-release.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
source "$here/release-common.sh"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
pass=0
fail() { echo "FAIL: $1" >&2; exit 1; }
ok() { pass=$((pass + 1)); echo "  ok: $1"; }
expect_fail() { local what="$1"; shift; if "$@" >/dev/null 2>&1; then fail "$what should have failed"; fi; ok "$what fails"; }

version="$(bash "$here/release-version.sh")"
valid_version "$version" || fail "release-version printed '$version'"
ok "release version is $version"
[[ "$(bash "$here/release-version.sh" "v$version")" == "$version" ]] || fail "matching tag"
ok "a matching tag passes"
expect_fail "a tag that does not match" bash "$here/release-version.sh" "v9.9.9"

# A fake tauri bundle for version 1.2.3.
v=1.2.3
bundle="$tmp/bundle"
mkdir -p "$bundle/dmg" "$bundle/macos"
echo "dmg bytes" >"$bundle/dmg/LimaDeck_${v}_aarch64.dmg"
echo "tar bytes" >"$bundle/macos/LimaDeck.app.tar.gz"
printf 'dW50cnVzdGVkIHNpZw==' >"$bundle/macos/LimaDeck.app.tar.gz.sig"
out="$tmp/out"
PUB_DATE=2026-12-01T00:00:00Z RELEASE_NOTES=$'First "release"\nwith notes' bash "$here/collect-release.sh" "$v" "$bundle" "$out" >/dev/null
for f in "LimaDeck_${v}_aarch64.dmg" "LimaDeck_${v}_aarch64.app.tar.gz" "LimaDeck_${v}_aarch64.app.tar.gz.sig" latest.json checksums.txt; do
    [[ -f "$out/$f" ]] || fail "collect-release did not write $f"
done
ok "collect-release writes the five release files"
(cd "$out" && check_sums checksums.txt) || fail "checksums.txt does not verify"
[[ "$(wc -l <"$out/checksums.txt")" -eq 2 ]] || fail "checksums.txt should list the DMG and the archive"
ok "checksums.txt verifies"
python3 - "$out/latest.json" "$v" <<'PY' || fail "latest.json is wrong"
import json, sys
d = json.load(open(sys.argv[1])); v = sys.argv[2]
assert d["version"] == v, d
assert d["notes"] == 'First "release"\nwith notes', d["notes"]
assert d["pub_date"] == "2026-12-01T00:00:00Z"
p = d["platforms"]["darwin-aarch64"]
assert p["signature"] == "dW50cnVzdGVkIHNpZw=="
assert p["url"] == f"https://github.com/abogoyavlensky/limadeck/releases/download/v{v}/LimaDeck_{v}_aarch64.app.tar.gz", p["url"]
PY
ok "latest.json names the version, notes, signature and URL"
rm "$bundle/macos/LimaDeck.app.tar.gz.sig"
expect_fail "collect-release without a signature" bash "$here/collect-release.sh" "$v" "$bundle" "$tmp/out2"

cask="$(bash "$here/generate-cask.sh" "$v" "$out/checksums.txt")"
sha="$(sha256 "$out/LimaDeck_${v}_aarch64.dmg")"
grep -q "version \"$v\"" <<<"$cask" || fail "cask version"
grep -q "sha256 \"$sha\"" <<<"$cask" || fail "cask sha256"
grep -q 'url "https://github.com/abogoyavlensky/limadeck/releases/download/v#{version}/LimaDeck_#{version}_aarch64.dmg"' <<<"$cask" || fail "cask url"
grep -q 'depends_on macos: ">= :ventura"' <<<"$cask" || fail "cask macOS"
grep -q 'auto_updates true' <<<"$cask" || fail "cask auto_updates"
grep -q 'app "LimaDeck.app"' <<<"$cask" || fail "cask app"
ok "the cask installs the DMG with its checksum"
expect_fail "a cask for a version without a checksum" bash "$here/generate-cask.sh" 9.9.9 "$out/checksums.txt"

# A stand-in gh: releases live in a directory, one subdirectory per tag.
bin="$tmp/bin"
mkdir -p "$bin" "$tmp/gh"
cat >"$bin/gh" <<'GH'
#!/usr/bin/env bash
set -euo pipefail
root="$FAKE_GH"
[[ "$1" == release ]] || { echo "fake gh: $*" >&2; exit 2; }
cmd="$2"; tag="$3"; shift 3
args=()
while [[ $# -gt 0 ]]; do
  case "$1" in --repo) shift 2 ;; *) args+=("$1"); shift ;; esac
done
set -- "${args[@]+"${args[@]}"}"
rel="$root/$tag"
case "$cmd" in
view)
  [[ -d "$rel" ]] || { echo "release not found" >&2; exit 1; }
  if [[ " $* " == *" isDraft "* ]]; then cat "$rel/.draft"; else ls -1 "$rel/assets"; fi ;;
create) mkdir -p "$rel/assets"; echo true >"$rel/.draft" ;;
upload)
  for a in "$@"; do [[ "$a" == --* ]] && continue; cp "$a" "$rel/assets/"; done
  [[ -n "${FAKE_GH_CORRUPT:-}" ]] && echo corrupt >>"$rel/assets/$FAKE_GH_CORRUPT"; true ;;
download)
  dir=""; pats=()
  while [[ $# -gt 0 ]]; do case "$1" in --dir) dir="$2"; shift 2 ;; --pattern) pats+=("$2"); shift 2 ;; *) shift ;; esac; done
  for p in "${pats[@]}"; do cp "$rel/assets/$p" "$dir/"; done ;;
edit) echo false >"$rel/.draft" ;;
*) echo "fake gh: release $cmd" >&2; exit 2 ;;
esac
GH
chmod +x "$bin/gh"
# `--json assets --jq ...` asks for asset names; `--json isDraft` for the flag.
export FAKE_GH="$tmp/gh" PATH="$bin:$PATH"

FAKE_GH_CORRUPT="LimaDeck_${v}_aarch64.dmg" bash "$here/publish-release.sh" "v$v" "$out" >/dev/null 2>&1 && fail "a corrupted upload was published"
[[ "$(cat "$tmp/gh/v$v/.draft")" == true ]] || fail "a corrupted upload left the release published"
ok "a corrupted upload stays a draft"
bash "$here/publish-release.sh" "v$v" "$out" >/dev/null
[[ "$(cat "$tmp/gh/v$v/.draft")" == false ]] || fail "the release was not published"
[[ "$(ls "$tmp/gh/v$v/assets" | wc -l)" -eq 5 ]] || fail "the release should have five assets"
ok "publish-release resumes the draft, checks the assets and publishes"
expect_fail "publishing an already published release" bash "$here/publish-release.sh" "v$v" "$out"
expect_fail "publishing a non-release tag" bash "$here/publish-release.sh" "1.2.3" "$out"

# The tap: a bare repository and a clone of it.
git init -q --bare "$tmp/tap.git" -b main
git clone -q "$tmp/tap.git" "$tmp/tap" 2>/dev/null
git -C "$tmp/tap" -c user.name=t -c user.email=t@t commit -q --allow-empty -m init
git -C "$tmp/tap" push -q origin HEAD:main
bash "$here/update-tap.sh" "$v" "$out/checksums.txt" "$tmp/tap" >/dev/null
git -C "$tmp/tap.git" show main:Casks/limadeck.rb | grep -q "version \"$v\"" || fail "the tap has no cask for $v"
ok "update-tap pushes Casks/limadeck.rb"
msg="$(bash "$here/update-tap.sh" "$v" "$out/checksums.txt" "$tmp/tap")"
grep -q "nothing to push" <<<"$msg" || fail "an unchanged cask was pushed again"
ok "an unchanged cask makes no commit"
old="$tmp/old"; mkdir -p "$old"
echo "$(sha256 "$out/LimaDeck_${v}_aarch64.dmg")  LimaDeck_1.0.0_aarch64.dmg" >"$old/checksums.txt"
expect_fail "replacing a newer cask with an older one" bash "$here/update-tap.sh" 1.0.0 "$old/checksums.txt" "$tmp/tap"

echo "All $pass release script checks passed."
