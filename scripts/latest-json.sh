#!/usr/bin/env bash
# Print the updater manifest (latest.json) for a release: the version, the
# notes, and the signed updater archive for Apple silicon.
#   bash scripts/latest-json.sh VERSION SIGNATURE_FILE [NOTES] > latest.json
set -euo pipefail
source "$(dirname "$0")/release-common.sh"

[[ $# -ge 2 ]] || die "usage: latest-json.sh VERSION SIGNATURE_FILE [NOTES]"
version="$1"
sig_file="$2"
notes="${3:-LimaDeck $version}"
valid_version "$version" || die "VERSION must be MAJOR.MINOR.PATCH, got '$version'"
[[ -s "$sig_file" ]] || die "signature file is missing or empty: $sig_file"
signature="$(tr -d '\n' <"$sig_file")"
url="https://github.com/$REPO/releases/download/v$version/$(updater_name "$version")"
pub_date="${PUB_DATE:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}"

json_string() {
    local s="$1"
    s="${s//\\/\\\\}"
    s="${s//\"/\\\"}"
    s="${s//$'\n'/\\n}"
    s="${s//$'\t'/\\t}"
    printf '"%s"' "$s"
}

cat <<JSON
{
  "version": "$version",
  "notes": $(json_string "$notes"),
  "pub_date": "$pub_date",
  "platforms": {
    "darwin-aarch64": {
      "signature": $(json_string "$signature"),
      "url": "$url"
    }
  }
}
JSON
