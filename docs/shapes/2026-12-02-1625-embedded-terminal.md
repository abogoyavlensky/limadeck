# Shape: Built-in terminal with ghostty-web

**Status: in progress on `v1` · 6/6** · base `1d7937c` · 2026-12-02

Origin: a discussion on 2026-12-02 on whether LimaDeck could use libghostty in-app.
It pulls VISION's "Embedded terminal" from Later into the v1 PR on branch `v1`.

## Why

Open shell sends you to another app today: Terminal, iTerm or Ghostty, which on Linux is
`x-terminal-emulator`. That launch has never been verified on a Mac. Getting into a VM is the
most common thing you do after starting it, so it should happen inside LimaDeck, next to the
VM's status, with Ghostty's terminal engine doing the work.

## Items

1. [x] **A shell session per running VM, inside the app.** With LimaDeck chosen, Open shell
   (header, run view, menu bar) runs `limactl shell <name>` in a PTY in the backend and shows
   ghostty-web in place of the details. Its header strip has the name, the session state,
   Details, and End session.
2. [x] **Sessions survive navigation.** Switching instances, opening Edit or hiding the window
   keeps the session and its scrollback (the terminal lives outside React and moves between
   views). There is one session per VM, and a second Open shell shows the same one. The sidebar
   row shows a terminal glyph while a session is live. Quitting ends every session; VMs keep
   running.
3. [x] **A real terminal, sized to fit.** ghostty-web 0.4.0 draws it in JetBrains Mono, with a
   light theme from design C's tokens. It fits its area and resizes the PTY with the window.
   Output reaches it as raw bytes. Cmd+click on a web link opens the browser; copy and paste
   are left to the webview's native events.
   > Deviation: links go through a new `open_url` command (http and https only), because
   > ghostty-web's `window.open` does nothing in a webview.
4. [x] **An ended session says so.** The terminal stays readable under a "Session ended" box
   with the reason: the shell exited (with its code), you ended it, the VM stopped, or the
   connection closed. Reconnect appears while the VM runs; it resets leftover terminal modes and
   starts a new session below the old output. A session that can't start shows why in the same
   box.
5. [x] **The terminal choice includes LimaDeck.** "Open shell in" lists LimaDeck first and uses
   it by default. Terminal, iTerm and Ghostty remain on macOS, and the system terminal on
   Linux. A saved choice is kept, and one that's no longer installed falls back to an external
   terminal.
6. [x] **Open shell from the menu bar** with LimaDeck chosen shows the window, selects the VM,
   and opens or focuses its session. It also clears a finished failure that would otherwise be
   shown instead.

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
  > Deviation: `connect-src` also gains `data:`, because ghostty-web `fetch`es that data URL
  > before it compiles the WASM.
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
