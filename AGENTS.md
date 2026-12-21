# LimaDeck - agent notes

LimaDeck is a macOS desktop app for Lima VMs. Tauri v2: a Rust backend in
`src-tauri/` that runs `limactl` as a subprocess, pure logic in `core/`
(no Tauri; parsing, commands, menus, forms), and a React + Vite + Tailwind
frontend in `src/`.

- Plan, settled decisions and product rules: `docs/ROADMAP.md`. Why: `docs/VISION.md`.
- Design: direction C in `docs/design/C-*.dc.html` (tokens in `src/index.css`).
- Landing page: `landing/` (plain HTML, CSS and JS, no build). Its demo copies
  the app's wording, so a change to the New VM, Edit or menu bar text belongs
  there too. `pages.yml` publishes it at limadeck.absky.dev after each release.
- Releasing: `docs/RELEASE.md`. Lessons from earlier runs: `docs/KNOWLEDGE.md`.

## Commands

| | |
|---|---|
| `npm install` | frontend and tool dependencies |
| `cargo test -p limadeck-core` | core tests (any OS, no system libraries) |
| `cargo test --workspace` / `cargo clippy --workspace --all-targets -- -D warnings` | everything (Linux needs Tauri's WebKitGTK 4.1 libraries) |
| `npm run lint` / `npx tsc -b` / `npm test` | frontend lint, types, unit tests |
| `npm run e2e:ui` | Playwright UI tests against the fake backend (`src/lib/fake.ts`) |
| `bash scripts/test-release.sh` | release scripts with stand-ins for gh and the tap |
| `e2e/dev.sh <cmd>` | run a command in the Linux dev container (WebKitGTK, Xvfb, QEMU, real Lima) |
| `e2e/dev.sh e2e/app/run.sh` | end-to-end: the real app under Xvfb via tauri-driver against real Lima (needs /dev/kvm; ~10 min) |
| `npm run dev` | the UI in a browser with the fake backend (`?lima=missing`, `?instances=none`) |
| `npm run tauri dev` | the app with hot reload |
| `node scripts/icons.mjs` | regenerate the app and menu bar icons |
| `SHOTS=<dir> npx playwright test shots` | render every screen into `<dir>` (the README uses `main`, `starting`, `edit-yaml` and `terminal` in `docs/screenshots/`) |

## Rules that bite

- `limactl` is the contract. Change instances only through it; the one
  exception is the YAML editor writing `lima.yaml` after `limactl validate`
  (see ROADMAP). Never point tests at a real `~/.lima`: the e2e suite uses
  its own `LIMA_HOME`.
- Every new `#[tauri::command]` goes in `generate_handler!` in `main.rs`, and
  every plugin API the page calls needs a permission in
  `src-tauri/capabilities/default.json`, or it is denied at runtime.
- The fake backend mirrors the real commands. A new or changed command needs
  the same change in `src/lib/fake.ts`, or the UI tests test fiction.
- Logic the tray, terminal or forms depend on lives in `core/` as pure
  functions with tests: the menu bar can't be clicked in tests, and Lima's
  output formats are pinned by fixtures in `core/tests/fixtures/`.
- The built-in terminal's text is on a canvas: tests read it from the
  terminal buffer (`window.__terminalText(name)`), and the fake backend's echo
  shell answers `uname`, `seq` and `exit`.
- macOS-only code (`appmenu.rs`, title bar, external terminals) stays behind
  `cfg(target_os = "macos")` so the Linux build and tests stay clean.
- Never commit the updater private key; only its public key is in
  `tauri.conf.json`.
- The version lives in `package.json` (Tauri reads it) and must match
  `[workspace.package]` in `Cargo.toml`.
- Commit only when asked. Never push without being asked.

## Backlog

`docs/backlog/` holds known issues and ideas that are not being worked on yet.

- One file per issue, named after it (`format-selection-column-offset.md`).
- Each file starts with `**Status: open**`. When a plan is written for it,
  change the status to `**Status: planned**` with a `Plan: docs/plans/...`
  line under it; when the work ships, change it to `**Status: done**` with a
  line saying where it landed. Never delete an entry.
- "What's in the backlog?" means the open files — list every file whose status
  is not done, with its title.
- Adding an entry is its own commit (`Backlog: <what>`), never mixed with code.
