# shellcheck shell=bash disable=SC2034
# Shared by the release scripts: the app's identity, its minimum macOS and
# the release file names. Sourced, not run.

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_NAME="LimaDeck"
BUNDLE_ID="io.github.abogoyavlensky.limadeck"
REPO="${GITHUB_REPOSITORY:-abogoyavlensky/limadeck}"
# Lima's VZ driver needs macOS 13; tauri.conf.json says the same.
MACOS_MIN="13.0"

die() { echo "${0##*/}: $1" >&2; exit 1; }

# Only a stable MAJOR.MINOR.PATCH is a release version.
valid_version() {
    [[ "$1" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]
}

# The release version: package.json's "version" (tauri.conf.json reads it
# from there), which must match the Cargo workspace version.
read_version() {
    local v c
    v="$(sed -n 's/^  "version": "\(.*\)",$/\1/p' "$ROOT/package.json" | head -1)"
    valid_version "$v" || die "package.json version must be MAJOR.MINOR.PATCH, got '$v'"
    c="$(sed -n '/^\[workspace.package\]/,/^\[/s/^version = "\(.*\)"$/\1/p' "$ROOT/Cargo.toml" | head -1)"
    [[ "$c" == "$v" ]] || die "Cargo.toml workspace version '$c' differs from package.json '$v'"
    echo "$v"
}

dmg_name() { echo "${APP_NAME}_$1_aarch64.dmg"; }
updater_name() { echo "${APP_NAME}_$1_aarch64.app.tar.gz"; }

# Homebrew's name for the minimum macOS.
macos_codename() {
    case "$1" in
    13.0) echo ventura ;;
    14.0) echo sonoma ;;
    15.0) echo sequoia ;;
    26.0) echo tahoe ;;
    *) die "no Homebrew name for macOS $1" ;;
    esac
}

# sha256 of a file, on macOS and Linux.
sha256() {
    if command -v shasum >/dev/null; then shasum -a 256 "$1" | cut -d' ' -f1; else sha256sum "$1" | cut -d' ' -f1; fi
}

check_sums() {
    if command -v shasum >/dev/null; then shasum -a 256 -c "$1" >/dev/null; else sha256sum -c "$1" >/dev/null; fi
}
