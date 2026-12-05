#!/usr/bin/env bash
# CI only (macOS): import the Developer ID certificate into a temporary
# keychain that codesign and Tauri's bundler use, and store the notary
# credentials in it. Prints nothing secret. Undo with `macos-keychain.sh delete`.
#
# Needs APPLE_CERTIFICATE_P12_BASE64, APPLE_CERTIFICATE_PASSWORD,
# APPLE_SIGNING_IDENTITY, APPLE_ID, APPLE_TEAM_ID, APPLE_APP_SPECIFIC_PASSWORD.
set -euo pipefail
source "$(dirname "$0")/release-common.sh"

keychain="${RUNNER_TEMP:-/tmp}/limadeck-signing.keychain-db"
profile="limadeck-notary"

if [[ "${1:-}" == "delete" ]]; then
    security delete-keychain "$keychain" 2>/dev/null || true
    exit 0
fi

for v in APPLE_CERTIFICATE_P12_BASE64 APPLE_CERTIFICATE_PASSWORD APPLE_SIGNING_IDENTITY APPLE_ID APPLE_TEAM_ID APPLE_APP_SPECIFIC_PASSWORD; do
    [[ -n "${!v:-}" ]] || die "$v is not set"
done

password="$(openssl rand -hex 24)"
p12="$(mktemp)"
trap 'rm -f "$p12"' EXIT
printf '%s' "$APPLE_CERTIFICATE_P12_BASE64" | base64 --decode >"$p12"

security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 21600 "$keychain"
security unlock-keychain -p "$password" "$keychain"
security import "$p12" -k "$keychain" -f pkcs12 -P "$APPLE_CERTIFICATE_PASSWORD" -T /usr/bin/codesign -T /usr/bin/security ||
    die "could not import the certificate (check APPLE_CERTIFICATE_P12_BASE64 and its password)"
security set-key-partition-list -S apple-tool:,apple: -k "$password" "$keychain" >/dev/null
# Put it first in the search list, keeping the login keychain.
security list-keychains -d user -s "$keychain" $(security list-keychains -d user | tr -d '"')
security find-identity -v -p codesigning "$keychain" | grep -qF "$APPLE_SIGNING_IDENTITY" ||
    die "no signing identity '$APPLE_SIGNING_IDENTITY' in the imported certificate"
xcrun notarytool store-credentials "$profile" --apple-id "$APPLE_ID" --team-id "$APPLE_TEAM_ID" \
    --password "$APPLE_APP_SPECIFIC_PASSWORD" --keychain "$keychain" >/dev/null ||
    die "could not store the notary credentials (check APPLE_ID, APPLE_TEAM_ID, APPLE_APP_SPECIFIC_PASSWORD)"
echo "Signing keychain ready."
