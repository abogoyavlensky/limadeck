# Releasing LimaDeck

A release is a signed and notarized `LimaDeck.app` for Apple silicon Macs on
macOS 13 or newer. Each release on GitHub has these files:

- `LimaDeck_X.Y.Z_aarch64.dmg`, notarized and stapled, for direct download
  and for the Homebrew cask
- `LimaDeck_X.Y.Z_aarch64.app.tar.gz` and its `.sig`, which the in-app
  updater downloads and verifies
- `latest.json`, the updater's manifest
- `checksums.txt`

Users install it with:

```sh
brew install --cask abogoyavlensky/tap/limadeck
```

Pushing a `v*` tag does all of it in `.github/workflows/release.yml`. Your
part is the one-time setup below and, for each release, a version bump and a
tag.

## One-time setup

The workflow reads these repository secrets (Settings → Secrets and
variables → Actions, or `gh secret set NAME -R abogoyavlensky/limadeck`,
which prompts for the value). The Apple ones are the same as Quel's.

| Secret | Value |
|---|---|
| `APPLE_CERTIFICATE_P12_BASE64` | the Developer ID Application certificate and its private key, exported as `.p12` and base64-encoded |
| `APPLE_CERTIFICATE_PASSWORD` | the password set on that `.p12` export |
| `APPLE_SIGNING_IDENTITY` | `Developer ID Application: Name (TEAMID)` |
| `APPLE_TEAM_ID` | the 10-character team ID |
| `APPLE_ID` | the Apple ID email that notarizes |
| `APPLE_APP_SPECIFIC_PASSWORD` | an app-specific password of that Apple ID, used only by CI |
| `TAURI_SIGNING_PRIVATE_KEY` | the updater's private key (see below) |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | its password; leave unset if it has none |
| `HOMEBREW_TAP_TOKEN` | a fine-grained token with Contents read and write on `abogoyavlensky/homebrew-tap` only |

**The certificate.** In Keychain Access → login → My Certificates, check
that a private key sits under the Developer ID Application certificate,
then export it as `.p12` with a strong password and upload it without
printing it:

```sh
base64 -i DeveloperID.p12 | gh secret set APPLE_CERTIFICATE_P12_BASE64 -R abogoyavlensky/limadeck
```

The identity name and team ID come from
`security find-identity -v -p codesigning`.

**The updater key.** Updates are accepted only when signed with the private
key whose public key is in `src-tauri/tauri.conf.json`
(`plugins.updater.pubkey`). A key pair was generated for v1 at
`~/.tauri/limadeck-updater.key` (no password) on the development machine.
Upload it once:

```sh
gh secret set TAURI_SIGNING_PRIVATE_KEY -R abogoyavlensky/limadeck < ~/.tauri/limadeck-updater.key
```

Keep a copy in a password manager. If the private key is lost, installed
copies can no longer be updated in place; users would reinstall through
Homebrew or the DMG. To use a different key (for example one with a
password), generate it with
`npx tauri signer generate -w ~/.tauri/limadeck-updater.key`, put the new
`.pub` contents in `tauri.conf.json` before the first release, and update
both secrets.

**Renewals.** The certificate is valid for five years. Apple revokes every
app-specific password when the Apple ID password changes. Either event means
replacing the matching secrets.

## Cutting a release

1. Bump the version in `package.json` and in `[workspace.package]` in
   `Cargo.toml` to the same `MAJOR.MINOR.PATCH`. Run `npm install` so
   `package-lock.json` follows. Merge it.
2. Tag the merge commit on `master` and push only that tag:

   ```sh
   git switch master && git pull
   git tag -a v0.1.0 -m "LimaDeck 0.1.0"
   git push origin v0.1.0
   ```

   Never `git push --tags`: every `v*` tag starts a release. Push one release
   tag at a time and wait for its run to finish.
3. Watch it: `gh run watch -R abogoyavlensky/limadeck`. When it is green, the
   release is on GitHub and `Casks/limadeck.rb` in the tap names the new
   version.

The jobs, in order:

- **gate** checks that the tag is exactly `v` plus the version and that
  every secret is set. If the tag's release is already published, it skips
  to **tap**.
- **ci** is the normal CI on the tagged commit, including the end-to-end
  tests against real Lima.
- **build** runs on `macos-15`. It imports the certificate into a temporary
  keychain, then `tauri build` signs the app with the hardened runtime,
  notarizes and staples it, and signs the updater archive. The DMG is then
  signed, notarized and stapled itself, and `scripts/verify-macos.sh`
  checks the DMG as a user gets it: Gatekeeper accepts the DMG and the app,
  and both have stapled tickets. The keychain is deleted at the end, also
  when a step fails.
- **publish** uploads the files to a draft release, downloads them back and
  compares them, and only then publishes.
- **tap** writes `Casks/limadeck.rb` in the tap and pushes it.

### A rehearsal

Run the workflow by hand to build, sign, notarize and check without
publishing. The files are kept as a workflow artifact for 14 days:

```sh
gh workflow run release.yml -R abogoyavlensky/limadeck --ref master
gh run download -R abogoyavlensky/limadeck RUN_ID
```

## The landing page

`.github/workflows/pages.yml` publishes `landing/` at
https://limadeck.absky.dev after each successful release, from the release's
tag, so the page never describes something the download doesn't have. To
publish a fix to the page between releases, run it by hand; it takes the page
from `master`, so check that `landing/` there describes only released features:

```sh
gh workflow run pages.yml -R abogoyavlensky/limadeck --ref master
```

One-time setup, in this order:

1. Settings → Pages → Build and deployment → Source: **GitHub Actions**.
2. On the same page, set Custom domain to `limadeck.absky.dev`. Do this before
   the DNS record, so nobody else can claim the name on GitHub. No `CNAME` file
   is needed: GitHub ignores it for sites published by a workflow.
3. In the DNS of `absky.dev`, add a `CNAME` record from `limadeck` to
   `abogoyavlensky.github.io`.
4. When GitHub has issued the certificate, tick **Enforce HTTPS**.

If a run fails because Pages is not enabled, do step 1 and rerun it. It is a
separate workflow, so it can't hold up or undo a release.

## When a release fails

- **gate: "tag ... does not match the version".** Nothing was built. Delete
  the tag (`git push origin :refs/tags/vX.Y.Z` and `git tag -d vX.Y.Z`),
  fix the version or the tag, and tag again.
- **gate: "missing repository secrets".** Set them, then rerun the workflow.
- **build: "could not import the certificate" / "no signing identity".**
  The `.p12`, its password or `APPLE_SIGNING_IDENTITY` is wrong.
- **build: "could not store the notary credentials".** `APPLE_ID`,
  `APPLE_TEAM_ID` or `APPLE_APP_SPECIFIC_PASSWORD` is wrong or revoked.
- **build: tauri's notarization or "notarization was not accepted".** The
  log names each problem Apple found.
- **build: "no signed updater archive".** `TAURI_SIGNING_PRIVATE_KEY` (or
  its password) is missing or wrong.
- **publish failed.** "Re-run failed jobs" resumes the draft with the same
  build. A published release is never changed; if one is wrong, release a
  new version.
- **tap failed.** "Re-run failed jobs"; with the release published, the gate
  goes straight to the tap update.

The scripts behind these steps are tested without Apple or GitHub by
`bash scripts/test-release.sh`.

## How users get a release

Running copies check `latest.json` at launch and every six hours. When a
newer version is there, an Update button appears in the sidebar; the app
downloads the archive, verifies its signature against the public key, and
relaunches. Running VMs are not affected. The cask says `auto_updates true`,
so a plain `brew upgrade` skips LimaDeck; `brew upgrade --cask limadeck`
still upgrades it.

Settings live in `~/Library/Application Support/io.github.abogoyavlensky.limadeck`.
An upgrade replaces only `LimaDeck.app`.
