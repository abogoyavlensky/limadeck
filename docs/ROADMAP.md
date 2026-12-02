# LimaDeck — v1 roadmap

v1 is a shippable macOS app for managing Lima VMs: something a stranger can install with
Homebrew or a DMG, open without warnings, and use every day. The why and the longer view
(v2 agent sandboxes and beyond) live in [VISION.md](VISION.md).

Each phase below is one shape in `docs/shapes/` and one PR. Tick items as they ship. Rules that
later work must keep honouring go under [Product rules](#product-rules).

## Settled decisions

| Area | Decision |
|---|---|
| Platform | macOS on Apple silicon only. Linux and Windows come after v1. |
| Shell | Tauri v2 with a Rust backend that calls `limactl` as a subprocess and reads its JSON. |
| Frontend | Vite, React, TypeScript, Tailwind v4, shadcn/ui (neutral base), lucide icons, zustand, TanStack Query, CodeMirror 6 for YAML, oxlint, vitest, Playwright. The same setup as `../quel/frontend`. |
| Design | Direction **C · Neutral desktop** (`docs/design/C-*.dc.html`), with the tweaks below. Direction A is dropped. |
| Typography | System UI font (`-apple-system`, SF). JetBrains Mono for paths, addresses and logs, bundled with `@fontsource`. No fonts or scripts are fetched at runtime. |
| Window chrome | Overlay title bar: macOS draws the traffic lights inset into the sidebar, where the design shows them. The top of the sidebar and the header strip are drag regions. |
| Theme | Light only in v1. All colours go through CSS tokens, so dark mode is a later token set rather than a rewrite. |
| Menu bar | A **native tray menu** (`NSMenu` through Tauri's tray and menu APIs), not a webview popover. It has no focus, positioning or multi-display quirks. This replaces the `MenuBar` and `C-MenuBar` artboards. |
| Lima | The user's own install (`brew install lima`), detected and version-checked at launch. No bundled sidecar. |
| Distribution | A Homebrew cask in `abogoyavlensky/homebrew-tap` and a DMG on GitHub Releases, both signed and notarized. Built by a tag-triggered release workflow modelled on Quel's. |
| Updates | In-app updates through `tauri-plugin-updater` from GitHub Releases. The cask says `auto_updates true`. |

`../quel` is the reference for the frontend setup (Vite config, shadcn, oxlint, vitest,
Playwright) and for the release pipeline: the gate → ci → build → publish → tap jobs, the
secrets, `docs/RELEASE.md`, and the cask generator. Tauri's bundler replaces Quel's hand-written
packaging and signing scripts, and Tauri's updater replaces Quel's Wails updater.

## Product rules

- **`limactl` is the contract.** Every change to an instance goes through `limactl`. The app
  reads `~/.lima` (or `$LIMA_HOME`) only to watch for changes and to read logs.
- **Status is live.** Starting, stopping, creating or deleting an instance, from the app or from
  a terminal, shows up in the app within about two seconds, with no manual refresh.
- **VMs outlive the app.** Closing the window or quitting LimaDeck never stops a VM.
- **One action at a time per instance.** While an instance is starting, stopping, restarting or
  being edited, its other actions are disabled, and the header says why. Other instances stay
  fully usable.
- **Long actions show their output.** Start, stop, restart and create stream `limactl` output.
  There is never a spinner with nothing under it.
- **Failures are explained, not swallowed.** A failed action keeps its output on screen,
  includes the tail of `ha.stderr.log` when relevant, and leaves the user a next step (retry,
  edit, delete).
- **Destructive actions confirm.** Deleting needs the instance name typed in. A protected
  instance can't be deleted from the app, and the app says how to unprotect it.
- **Missing or old Lima is a state, not a crash.** The app shows install or upgrade guidance
  with a re-check button.
- **The app needs no network** except to check for updates.

## Phase 0 — Foundation

- [ ] Pin the remaining facts: minimum Lima version (lean: 2.0), minimum macOS (lean: 13, which
      is Lima's floor for VZ; confirm; Quel's cask generator only maps 15 and 26, so 13 needs a
      `ventura` mapping), and the bundle ID (`io.github.abogoyavlensky.limadeck`).
      Capture real `limactl list --json` output for Running, Stopped and Broken instances as
      test fixtures.
- [ ] Scaffold: the Tauri v2 app, the Rust backend, the React frontend set up like Quel's, a
      mise toolchain file, and `AGENTS.md` with the commands. CI on Linux runs `cargo fmt`,
      clippy and Rust tests, plus frontend lint, test and build. A macOS job builds the app.
- [ ] Design C as code: the light palette as CSS tokens, the system and mono fonts, the overlay
      title bar with native traffic lights, and drag regions.
- [ ] Lima detection: found, missing or too old. Missing or old shows a full-window guidance
      screen (`brew install lima` / `brew upgrade lima`) with a re-check button. The sidebar
      footer shows the `limactl` version, as in the design.
- [ ] Instance list in the sidebar with name and status, and a read-only detail view
      (General, Resources, Mounts, Port forwards) matching `C-Main`.
- [ ] Empty state: with no instances, the main area says so and points to creating one.
- [ ] Live status from watching the Lima directory and the host agent's events, without
      polling.

**Done when:** on a Mac with Lima installed, `limactl start` and `limactl stop` in a terminal
change the app's status without touching the app, and on a Mac without Lima the app shows the
install guidance.

Rust and frontend code builds and tests on Linux too, so agents and CI can work there, using
fixture-driven tests and Playwright against Vite with Tauri's IPC mocked. Anything macOS-specific
(title bar, tray, terminals, signing) is verified on a Mac.

## Phase 1 — Lifecycle

- [ ] Start, stop and restart from the detail header. Output streams into the view from
      `C-Starting`, with elapsed time and a copy button.
- [ ] The per-instance action lock, with the header note "Actions are paused until the start
      finishes", and the list row showing the transient status.
- [ ] A stop that fails or hangs offers **Force stop** (`limactl stop --force`).
- [ ] The Broken view matching `C-Broken`: Lima's error details, the tail of `ha.stderr.log`,
      and the actions that still make sense (start, edit, delete).
- [ ] A failed start stays on its output with the error highlighted, not a silent return to
      Stopped.
- [ ] Open shell runs `limactl shell <name>` in the user's terminal: Terminal, iTerm or
      Ghostty. Only installed terminals are offered, Terminal is the default, and the choice is
      remembered.

**Done when:** on a real VZ instance, start, stop, restart and open shell all work, a failed
start shows why it failed, and two instances can be driven at once without either blocking the
other.

## Phase 2 — Create, edit, delete

- [ ] Create from template matching `C-Create`: the templates come from `limactl`. Fields are
      name (checked against Lima's naming rules and existing instances), CPUs, memory, disk,
      and mounts (a folder picker plus a writable toggle). It can optionally start after
      creating, with the output streamed.
- [ ] Edit form matching `C-Edit`: CPUs, memory, disk and mounts, applied with
      `limactl edit --set`. Limits Lima enforces (such as a disk that can't shrink) are shown in
      the form, not discovered as errors. `limactl edit` refuses a running instance ("cannot
      edit a running instance"), so on a running instance the form offers **Save & restart**:
      stop, edit, then start, with the output streamed like a restart.
- [ ] Edit YAML: a CodeMirror YAML editor for the full instance config. It is validated before
      saving, errors point to their line, and invalid YAML is never written.
- [ ] Delete matching `C-Delete`: the instance name must be typed in. A running instance is
      deleted with `--force`, and the wording says so. A protected instance shows how to
      unprotect it instead of a delete button.

**Done when:** an instance can be created, edited by form and by YAML, and deleted, all from
the app, and an invalid YAML edit cannot be saved.

## Phase 3 — Menu bar

- [ ] A monochrome template icon in the menu bar that follows the menu bar's appearance.
- [ ] The native menu lists every instance as `name — Status`. Each has a submenu with the
      actions that apply (Start, Stop or Restart), Open shell, and Show in LimaDeck. A busy
      instance shows its transient status, and its actions are disabled. Below the instances:
      Open LimaDeck, Open at login, and Quit LimaDeck.
- [ ] The menu is rebuilt from the same live status as the window, so it is current whenever
      it opens.
- [ ] Closing the main window keeps the app and its menu running. Open LimaDeck or a Dock click
      brings the window back. Quitting leaves VMs running.
- [ ] An action started from the menu that fails posts a macOS notification. Clicking the
      notification opens that instance in the window.

**Done when:** with the main window closed, every menu action works, and a failure from the
menu is never silent.

## Phase 4 — Ship

- [ ] The app icon from `docs/icon.png` and the menu bar template icon.
- [ ] A native app menu with About, the standard Edit items (so copy and paste work in every
      field), Window and Quit. Preferences hold the terminal choice and Open at login.
- [ ] A release workflow on a `v*` tag, modelled on Quel's: gate (the tag matches `VERSION`, and
      the secrets are set) → ci → build on `macos-15` (sign, notarize, staple) → publish (draft,
      re-download and verify, then publish) → tap. It reuses Quel's Apple secrets and adds the
      updater signing key. A manual run rehearses without publishing.
- [ ] Release artifacts:
  - `LimaDeck_X.Y.Z_aarch64.dmg`, notarized and stapled
  - the updater archive and its signature
  - `latest.json`
  - `checksums.txt`
- [ ] The cask `Casks/limadeck.rb`, generated from the checksums. It installs the app from the
      DMG and says `depends_on arch: :arm64`, the minimum macOS, and `auto_updates true`.
- [ ] In-app updates: check at launch and every six hours, show an Update control, verify the
      signature, then install and relaunch.
- [ ] `docs/RELEASE.md` in the style of Quel's: one-time setup, cutting a release, what to do
      when each job fails.
- [ ] A README with screenshots, both install paths, and requirements (Apple silicon, the
      minimum macOS, the minimum Lima).

**Done when:**

- On a clean Mac, both `brew install --cask abogoyavlensky/tap/limadeck` and the downloaded DMG
  give an app that opens without a Gatekeeper warning.
- A second release (0.1.1) reaches a running 0.1.0 through the updater.

## After v1

- Dark mode: a second token set.
- A Linux build.
- v2 agent sandboxes and the "Later" list in [VISION.md](VISION.md#roadmap).

## Open questions

- How the YAML editor saves. `limactl edit` has no whole-file input for an instance: it takes
  only `--set` yq expressions, or `$EDITOR` on a TTY, and it refuses running instances. There
  are two candidates:
  - a single `--set '. = load("<temp file>")'`, which keeps going through `limactl`, if Lima's
    yq evaluator allows `load`
  - writing `lima.yaml` only after `limactl validate` passes, while the instance is stopped,
    which would be the one exception to "`limactl` is the contract"

  Settle this in Phase 2.
- The exact `limactl list --json` shape (one object per line or an array, and whether it
  includes the resolved config). Answered by the Phase 0 fixtures.
- Whether Tauri's bundler notarizes the DMG itself or only the `.app` inside it. Check in
  Phase 4, and notarize the DMG separately if needed.
