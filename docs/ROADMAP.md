# LimaDeck — v1 roadmap

v1 is a shippable macOS app for managing Lima VMs: something a stranger can install with
Homebrew or a DMG, open without warnings, and use every day. The why and the longer view
(v2 agent sandboxes and beyond) live in [VISION.md](VISION.md).

Each phase below is one shape in `docs/shapes/` and one PR. Tick items as they ship.

**Status (2026-12-02):** every item is implemented and the Linux end-to-end suite passes against
real Lima. What only a Mac can prove is still open: the title bar, the real menu bar, the
external terminals, signing and notarization, the cask and DMG installs, and a real update. See each
phase's "Done when". Rules that
later work must keep honouring go under [Product rules](#product-rules).

## Settled decisions

| Area | Decision |
|---|---|
| Platform | macOS on Apple silicon only. Linux and Windows come after v1. |
| Shell | Tauri v2 with a Rust backend that calls `limactl` as a subprocess and reads its JSON. |
| Frontend | Vite, React, TypeScript, Tailwind v4, Radix primitives (dialogs) with small hand-written components in design C's style, lucide icons, zustand, CodeMirror 6 for YAML, oxlint, vitest, Playwright. Quel's setup minus shadcn and TanStack Query, which this app's few screens didn't need. |
| Design | Direction **C · Neutral desktop** (`docs/design/C-*.dc.html`), with the tweaks below. Direction A is dropped. The sidebar has no logo or app name: below the traffic lights it starts with the Instances label and its + button. |
| Typography | System UI font (`-apple-system`, SF). JetBrains Mono for paths, addresses and logs, bundled with `@fontsource`. No fonts or scripts are fetched at runtime. |
| Window chrome | Overlay title bar: macOS draws the traffic lights inset into an empty band at the top of the sidebar; Instances and + are the row below it. The band, the Instances row and the header strip are drag regions. The window opens at 1280×820 (980×620 at least). |
| Size | The whole webview zooms (75–175%) and starts at **125%**, so design C's 13px UI reads larger without a rem rewrite. View → Zoom In/Out/Reset Zoom (⌘=, ⌘−, ⌘0; Ctrl on Linux). The level and the sidebar's width (drag its border; 180–400 CSS px) are saved in `settings.json`. |
| Theme | Light only in v1. All colours go through CSS tokens, so dark mode is a later token set rather than a rewrite. |
| Menu bar | A **native tray menu** (`NSMenu` through Tauri's tray and menu APIs), not a webview popover. It has no focus, positioning or multi-display quirks. This replaces the `MenuBar` and `C-MenuBar` artboards. |
| Lima | The user's own install (`brew install lima`), detected and version-checked at launch. No bundled sidecar. |
| Distribution | A Homebrew cask in `abogoyavlensky/homebrew-tap` and a DMG on GitHub Releases, both signed and notarized. Built by a tag-triggered release workflow modelled on Quel's. |
| Updates | In-app updates through `tauri-plugin-updater` from GitHub Releases. The cask says `auto_updates true`. |

`../quel` is the reference for the frontend setup (Vite config, oxlint, vitest,
Playwright) and for the release pipeline: the gate → ci → build → publish → tap jobs, the
secrets, `docs/RELEASE.md`, and the cask generator. Tauri's bundler replaces Quel's hand-written
packaging and signing scripts, and Tauri's updater replaces Quel's Wails updater.

## Product rules

- **`limactl` is the contract.** Every change to an instance goes through `limactl`. The app
  reads `~/.lima` (or `$LIMA_HOME`) only to watch for changes and to read logs. The one
  exception is the YAML editor: Lima disables `load` in `--set` expressions and `limactl edit`
  takes no whole file, so the app writes `lima.yaml` itself, only after `limactl validate`
  accepts the text, atomically, and only while the instance is stopped (a running one is
  stopped first and started after).
- **Status is live.** Starting, stopping, creating or deleting an instance, from the app or from
  a terminal, shows up in the app within about two seconds, with no manual refresh.
- **VMs outlive the app.** Closing the window or quitting LimaDeck never stops a VM.
- **One action at a time per instance.** While an instance is starting, stopping, restarting or
  being edited, its other actions are disabled, and the header says why. Other instances stay
  fully usable.
- **Long actions show their output.** Start, stop, restart and create stream `limactl` output.
  There is never a spinner with nothing under it. The output goes to a panel at the bottom of
  the instance's page, and the page never switches away when an action ends: the last
  action's output stays in the panel until the next one. Actions from the menu bar update the
  page quietly, with their output a click away. Only a create, which has no page yet, takes
  the whole pane.
- **Failures are explained, not swallowed.** A failed action keeps its output on screen,
  includes the tail of `ha.stderr.log` when relevant, and leaves the user a next step (retry,
  edit, delete).
- **Destructive actions confirm.** Deleting needs the instance name typed in. A protected
  instance can't be deleted from the app, and the app says how to unprotect it.
- **Missing or old Lima is a state, not a crash.** The app shows install or upgrade guidance
  with a re-check button.
- **The app needs no network** except to check for updates.
- **Saving a running VM restarts it.** `limactl edit` refuses running instances, so saving the
  form or the YAML of a running VM is stop → save → start, labelled "Save and restart". A
  stopped VM is started after saving unless the user unchecks "Start after saving" (checked
  each time the editor opens): "Save and start".
- **The user's own YAML file is respected.** New VM shows what `limactl` resolves the file to and
  sends only what the user changes in the form; everything else in the file reaches Lima
  untouched, including mounts from its base templates. The form never refuses a value the user
  didn't change (the mounts list counts as one value). "No mounts by default" is for Lima's templates.
- **A shell is a session of the instance, not of the window.** The built-in terminal keeps one
  `limactl shell` session per running VM, with its scrollback, while the user moves between
  instances and screens or hides the window. Quitting ends the sessions, never the VMs. An
  ended session says why and stays readable.
- **Zoom moves the page, never native chrome.** The traffic lights and menus don't scale, so
  anything that lines up with them sizes itself in physical points (CSS px divided by
  `--zoom`). Every screen must work at 175% in the smallest window (560×354 CSS px):
  wrapping is fine, clipped or overlapping controls are not.
- **Only the user saves a size.** The sidebar's width is saved when the user drags or resets
  it; a narrow window or a high zoom may squeeze it without overwriting the saved width.
- **Closing the window is not quitting.** With the menu bar icon up, closing the window hides
  it; Quit (menu bar menu, app menu or Cmd+Q) ends the app. Without a menu bar icon (a Linux
  desktop with no tray host), closing quits, so the app is never unreachable.

## Phase 0 — Foundation

- [x] Pin the remaining facts: minimum Lima 2.0, minimum macOS 13 (the cask generator maps it
      to `ventura`), bundle ID `io.github.abogoyavlensky.limadeck`. Real `limactl list --json`
      output for Running, Stopped and Broken instances is in `core/tests/fixtures/`.
- [x] Scaffold: the Tauri v2 app, the Rust backend, the React frontend set up like Quel's, a
      mise toolchain file, and `AGENTS.md` with the commands. CI on Linux runs `cargo fmt`,
      clippy and Rust tests, plus frontend lint, test and build. A macOS job builds the app on pushes to master.
- [x] Design C as code: the light palette as CSS tokens, the system and mono fonts, the overlay
      title bar with native traffic lights, and drag regions.
- [x] Lima detection: found, missing or too old. Missing or old shows a full-window guidance
      screen (`brew install lima` / `brew upgrade lima`) with a re-check button. The sidebar
      footer shows the `limactl` version, as in the design.
- [x] Instance list in the sidebar with name and status, and a read-only detail view
      (General, Resources, Mounts, Port forwards) matching `C-Main`.
- [x] Empty state: with no instances, the main area says so and points to creating one.
- [x] Live status from watching the Lima directory and the host agent's events, without
      polling.

**Done when:** on a Mac with Lima installed, `limactl start` and `limactl stop` in a terminal
change the app's status without touching the app, and on a Mac without Lima the app shows the
install guidance.

Rust and frontend code builds and tests on Linux too, so agents and CI can work there, using
fixture-driven tests and Playwright against Vite with Tauri's IPC mocked. Anything macOS-specific
(title bar, tray, terminals, signing) is verified on a Mac.

## Phase 1 — Lifecycle

- [x] Start, stop and restart from the detail header. Output streams into the view from
      `C-Starting`, with elapsed time and a copy button.
- [x] The per-instance action lock, with the header note "Actions are paused until the start
      finishes", and the list row showing the transient status.
- [x] A stop that fails or hangs offers **Force stop** (`limactl stop --force`).
- [x] The Broken view matching `C-Broken`: Lima's error details, the tail of `ha.stderr.log`,
      and the actions that still make sense (start, edit, delete).
- [x] A failed start stays on its output with the error highlighted, not a silent return to
      Stopped.
- [x] The output panel: actions stream into a collapsible, resizable panel under the instance's
      details instead of replacing them, and the last run stays there afterwards
      (`docs/plans/2026-12-04-2237-output-panel.md`). `C-Starting` now applies only to
      creating a VM.
- [x] Open shell runs `limactl shell <name>` in LimaDeck's built-in terminal (ghostty-web
      over a PTY; added by `docs/shapes/2026-12-02-1625-embedded-terminal.md`) or in the user's
      terminal: Terminal, iTerm or Ghostty. Only installed terminals are offered, LimaDeck is
      the default, and the choice is
      remembered.

**Done when:** on a real VZ instance, start, stop, restart and open shell all work, a failed
start shows why it failed, and two instances can be driven at once without either blocking the
other.

## Phase 2 — Create, edit, delete

- [x] Create from template matching `C-Create` (the design's "Your templates" row is not in
      v1; a YAML file can be picked instead, and fills the form): the templates come from
      `limactl`. Fields are name (checked against Lima's naming rules and existing instances),
      CPUs, memory, disk, and mounts (a folder picker plus a writable toggle; none by default
      from a template, so the VM sees no host folders until the user adds one). It can optionally start after
      creating, with the output streamed.
- [x] Edit form matching `C-Edit`: CPUs, memory, disk and mounts, applied with
      `limactl edit --set`. Limits Lima enforces (such as a disk that can't shrink) are shown in
      the form, not discovered as errors. `limactl edit` refuses a running instance ("cannot
      edit a running instance"), so on a running instance the form offers **Save & restart**:
      stop, edit, then start, with the output streamed like a restart.
- [x] Edit YAML: a CodeMirror YAML editor for the full instance config. It is validated before
      saving, errors point to their line, and invalid YAML is never written.
- [x] Delete matching `C-Delete`: the instance name must be typed in. A running instance is
      deleted with `--force`, and the wording says so. A protected instance shows how to
      unprotect it instead of a delete button.

**Done when:** an instance can be created, edited by form and by YAML, and deleted, all from
the app, and an invalid YAML edit cannot be saved.

## Phase 3 — Menu bar

- [x] A monochrome template icon in the menu bar that follows the menu bar's appearance.
- [x] The native menu lists every instance as `name — Status`. Each has a submenu with the
      actions that apply (Start, Stop or Restart), Open shell, and Show in LimaDeck. A busy
      instance shows its transient status, and its actions are disabled. Below the instances:
      Open LimaDeck, Open at login, and Quit LimaDeck.
- [x] The menu is rebuilt from the same live status as the window, so it is current whenever
      it opens.
- [x] Closing the main window keeps the app and its menu running. Open LimaDeck or a Dock click
      brings the window back. Quitting leaves VMs running.
- [x] An action started from the menu that fails posts a macOS notification. Tauri's
      notification plugin can't report a click on desktop, so the next time the window is
      shown (a notification click activates the app) it opens the failed instance.

**Done when:** with the main window closed, every menu action works, and a failure from the
menu is never silent.

## Phase 4 — Ship

- [x] The app icon from `docs/icon.png` and the menu bar template icon.
- [x] A native app menu with About, the standard Edit items (so copy and paste work in every
      field), Window and Quit. Preferences hold the terminal choice and Open at login.
- [x] A release workflow on a `v*` tag, modelled on Quel's: gate (the tag matches the version in `package.json`, and
      the secrets are set) → ci → build on `macos-15` (sign, notarize, staple) → publish (draft,
      re-download and verify, then publish) → tap. It reuses Quel's Apple secrets and adds the
      updater signing key. A manual run rehearses without publishing.
- [x] Release artifacts:
  - `LimaDeck_X.Y.Z_aarch64.dmg`, notarized and stapled
  - the updater archive and its signature
  - `latest.json`
  - `checksums.txt`
- [x] The cask `Casks/limadeck.rb`, generated from the checksums. It installs the app from the
      DMG and says `depends_on arch: :arm64`, the minimum macOS, and `auto_updates true`.
- [x] In-app updates: check at launch and every six hours, show an Update control, verify the
      signature, then install and relaunch.
- [x] `docs/RELEASE.md` in the style of Quel's: one-time setup, cutting a release, what to do
      when each job fails.
- [x] A README with screenshots, both install paths, and requirements (Apple silicon, the
      minimum macOS, the minimum Lima).

**Done when:**

- On a clean Mac, both `brew install --cask abogoyavlensky/tap/limadeck` and the downloaded DMG
  give an app that opens without a Gatekeeper warning.
- A second release (0.1.1) reaches a running 0.1.0 through the updater.

## After v1

- Dark mode: a second token set.
- A Linux build.
- v2 agent sandboxes and the "Later" list in [VISION.md](VISION.md#roadmap).

## Settled during v1

- **How the YAML editor saves.** Lima's yq evaluator disables `load`, so `--set '. = load(...)'`
  is out. The app validates the text with `limactl validate` (a temp copy named `lima.yaml`)
  and writes `lima.yaml` atomically, only while the instance is stopped. This is the one
  exception to "`limactl` is the contract", written into the product rules.
- **The `limactl list --json` shape.** One JSON object per line (NDJSON), no resolved config.
  A Broken instance has an empty status; the reasons come only on stderr, as log lines.
- **DMG notarization.** Tauri notarizes and staples the `.app`; the DMG is notarized and
  stapled separately by `scripts/notarize-dmg.sh` in the release workflow.
