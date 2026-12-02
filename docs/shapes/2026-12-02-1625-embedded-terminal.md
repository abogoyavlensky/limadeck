# Shape: Built-in terminal with ghostty-web

**Status: in progress on `v1` · 0/6** · base `1d7937c` · 2026-12-02

Origin: a discussion on 2026-12-02 on whether LimaDeck could use libghostty in-app.
It pulls VISION's "Embedded terminal" from Later into the v1 PR on branch `v1`.

## Why

Open shell sends you to another app today: Terminal, iTerm or Ghostty, which on Linux is
`x-terminal-emulator`. That launch has never been verified on a Mac. Getting into a VM is the
most common thing you do after starting it, so it should happen inside LimaDeck, next to the
VM's status, with Ghostty's terminal engine doing the work.

## Items

1. [ ] **A shell session per running VM, inside the app.** With "LimaDeck" chosen in
   Settings, Open shell (header, run view, menu bar) runs `limactl shell <name>` in a PTY and
   shows it in the main area in place of the details. The view has a header strip with the
   instance name, a Details button to go back, and End session.
2. [ ] **Sessions survive navigation.** Switching instances, opening Edit or hiding the window
   keeps the session running with its scrollback, and Open shell returns to it. There is one
   session per instance, and a second Open shell focuses the existing one. The sidebar row
   marks an instance that has a live session. Quitting the app ends every session; VMs keep
   running.
3. [ ] **A real terminal, sized to fit.** ghostty-web draws it, using JetBrains Mono and a
   light theme from design C's tokens. It fills the area and resizes the PTY with the window.
   Keys, colours, full-screen programs (`vi`, `top`) and UTF-8 work, including multibyte
   characters split across reads. Cmd+C copies a selection, Cmd+V pastes, and links open in
   the browser.
4. [ ] **An ended session says so.** When the shell exits (`exit`, the VM stops, `limactl`
   fails), the terminal stays readable and shows "Session ended" with the exit reason, plus
   Reconnect (if the VM is still running) and Back to details. A session that can't start
   explains why in the same place. It never fails silently or shows a blank canvas.
5. [ ] **The terminal choice includes LimaDeck.** Settings' "Open shell in" adds LimaDeck as
   the first option and the default. Terminal, iTerm and Ghostty stay on macOS, and so does
   the system terminal on Linux. An existing `settings.json` keeps the user's choice.
6. [ ] **Open shell from the menu bar** with LimaDeck chosen shows the window, selects the
   instance and opens or focuses its session. With the window closed, the session starts
   when the window appears.

## UX principles

- The terminal is a view of an instance, like Edit or a run, not a separate window or tab
  bar. It matches the existing screens' header strip and spacing.
- While a session starts, the canvas shows "Connecting to <name>…" and never sits blank.
- Starting the terminal must not slow app launch: its code and WASM load the first time a
  session opens.
- Failures follow the product rule: say what happened, keep the output, offer a next step.

## Decisions

- **ghostty-web 0.4.0, pinned exactly** (MIT; Coder's WASM build of libghostty-vt with an
  xterm.js-compatible API, about 400 KB of WASM inlined in its JS): it is Ghostty's engine
  inside our webview. Its xterm.js API keeps `@xterm/xterm` as a fallback if it falls short.
- **The PTY lives in the Rust backend** (e.g. `portable-pty`), running `limactl shell <name>`
  with `TERM=xterm-256color`. Output is raw bytes, so the terminal decodes it, not the
  backend. It isn't macOS-only, so the Linux e2e suite tests it for real.
- **The CSP gains `'wasm-unsafe-eval'`** in `script-src`, and nothing broader, because the
  WASM is compiled from a data URL.
- **LimaDeck becomes the default terminal**: it is the only choice that works the same for
  everyone and can be tested. The external terminals stay for people who prefer them.
- **No `limactl` workarounds**: the session is exactly `limactl shell <name>`, which keeps
  "limactl is the contract".

## Non-goals

- A native Ghostty surface (Metal view) over the webview: libghostty-vt doesn't provide one,
  and overlaying a native view brings back focus, resize and stacking quirks.
- Several sessions per instance, split panes, or a tab bar.
- Keeping sessions across app restarts (tmux-style), or shells on the host.
- A terminal for a stopped VM, and "start then open shell" in one click.
- Dark mode for the terminal (v1 is light only).
- Settings for font, size or theme.

## Open

- The live-session marker on the sidebar row (a small terminal glyph or a dot).
- Whether End session asks for confirmation when a program is running. Lean: no.
- The exact wording of exit reasons, e.g. "The shell exited (code 1)" or "The VM stopped".

## Exit criteria

- **Check**: what CI runs. `npm run lint`, `npx tsc -b`, `npm test`, `npm run build`,
  `cargo fmt --all --check`, `cargo clippy --workspace --all-targets -- -D warnings` and
  `cargo test --workspace` (in `e2e/dev.sh` on Linux), plus `bash scripts/test-release.sh`.
- **Tests**: any pure logic goes in `core/` with unit tests (session state, exit reasons,
  the terminal choice with LimaDeck, migration of old settings). New commands go in
  `generate_handler!` and need the same change in `src/lib/fake.ts`. The fake gets a small
  echo shell that answers `uname` and `exit`.
- **End to end**:
  - `npm run e2e:ui` (`e2e/ui/app.spec.ts`): open a session, type a command and see the
    reply, switch away and back with the scrollback intact, exit and see "Session ended",
    Reconnect, the Settings choice, and the menu bar opening a session.
  - `e2e/dev.sh e2e/app/run.sh` (`e2e/app/lima.test.mjs`): on the running `e2e-ui` VM, open
    a session, type `uname -s` and read `Linux` from the terminal (read the terminal's
    buffer: the canvas has no text for WebDriver). Then `exit` and see "Session ended". Then
    stop the VM with a session open and see the session end, not hang.
  - Re-render the screenshots (`SHOTS=<dir> npx playwright test shots`) and add the
    terminal view to `docs/screenshots/` and the README.
- **Owner checks (Mac)**:
  - Typing feel, IME and dead keys.
  - Cmd+C and Cmd+V with the app's Edit menu.
  - `vi` and `top` at full screen.
  - Font rendering on Retina.
  - The menu bar opening a session with the window closed.

## Result

_Filled in by `impl`: what shipped, deviations from this shape, owner checks still to do, follow-ups (with backlog paths), and one line on what this shape could have said better._
