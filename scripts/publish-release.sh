#!/usr/bin/env bash
# Publish the GitHub Release for TAG from the files collect-release.sh put
# in DIR. The release is created as a draft, the assets are uploaded, then
# downloaded back and checked, and only then is it published. A draft left
# by a failed run is resumed; a published release is never changed.
#   GH_TOKEN=... bash scripts/publish-release.sh v0.1.0 DIR
set -euo pipefail
source "$(dirname "$0")/release-common.sh"

[[ $# -eq 2 ]] || die "usage: publish-release.sh TAG DIR"
tag="$1"
dir="$2"
version="${tag#v}"
valid_version "$version" && [[ "$tag" == "v$version" ]] || die "'$tag' is not a release tag (vMAJOR.MINOR.PATCH)"
dmg="$(dmg_name "$version")"
tarball="$(updater_name "$version")"
assets=("$dmg" "$tarball" "$tarball.sig" latest.json checksums.txt)
for f in "${assets[@]}"; do
    [[ -f "$dir/$f" ]] || die "$dir is missing $f"
done
(cd "$dir" && check_sums checksums.txt) || die "the files in $dir do not match checksums.txt"
grep -q "\"version\": \"$version\"" "$dir/latest.json" || die "latest.json is not for $version"

if ! draft="$(gh release view "$tag" --repo "$REPO" --json isDraft --jq .isDraft 2>&1)"; then
    [[ "$draft" == *"release not found"* ]] || die "gh release view $tag failed: $draft"
    draft=none
fi
case "$draft" in
none)
    echo "==> Creating draft release $tag"
    gh release create "$tag" --repo "$REPO" --draft --verify-tag --title "$APP_NAME $version" --generate-notes >/dev/null
    ;;
true) echo "==> Resuming draft release $tag" ;;
false) die "release $tag is already published; its assets are never replaced" ;;
*) die "unexpected answer from gh release view: $draft" ;;
esac

paths=()
for f in "${assets[@]}"; do paths+=("$dir/$f"); done
gh release upload "$tag" --repo "$REPO" "${paths[@]}" --clobber

echo "==> Checking the uploaded assets"
got="$(gh release view "$tag" --repo "$REPO" --json assets --jq '.assets[].name' | sort | tr '\n' ' ')"
want="$(printf '%s\n' "${assets[@]}" | sort | tr '\n' ' ')"
[[ "$got" == "$want" ]] || die "draft $tag has assets '$got', expected '$want'; not published"
back="$(mktemp -d)"
trap 'rm -rf "$back"' EXIT
patterns=()
for f in "${assets[@]}"; do patterns+=(--pattern "$f"); done
gh release download "$tag" --repo "$REPO" --dir "$back" "${patterns[@]}"
for f in "${assets[@]}"; do
    cmp -s "$dir/$f" "$back/$f" || die "the uploaded $f differs from the built one; not published"
done
echo "  ok: ${assets[*]}"

gh release edit "$tag" --repo "$REPO" --draft=false >/dev/null
echo "Published $tag."
