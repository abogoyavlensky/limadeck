#!/usr/bin/env bash
# Print the release version; with a TAG, also check it is exactly v+version.
#   bash scripts/release-version.sh [TAG]
set -euo pipefail
source "$(dirname "$0")/release-common.sh"
version="$(read_version)"
if [[ $# -ge 1 ]]; then
    [[ "$1" == "v$version" ]] || die "tag '$1' does not match the version $version (expected v$version)"
fi
echo "$version"
