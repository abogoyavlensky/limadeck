# Knowledge

Facts that cost time to find out. One bullet each; edit rather than repeat.

## Lima (2.3)

- `limactl list --json` prints one JSON object per line, not an array.
- An instance whose `lima.yaml` doesn't load has `"status": ""` and
  `"errors": []`/`[{}]`: Go errors marshal to empty objects. The text is only
  on stderr, in logfmt (`msg="instance \`x\` has errors" errors="[...]"`);
  `--log-format json` loses it too. `core::instance::list_errors` reads it.
- `limactl edit` refuses a running instance ("cannot edit a running
  instance"), so a running VM's edits are stop → edit → start.
- `--set` expressions can't use yq's `load`/`load_str`/`env` ("file
  operations have been disabled"), so the YAML editor can't go through
  `limactl edit`; it validates with `limactl validate FILE` and writes
  `lima.yaml` itself.
- `limactl template yq FILE EXPR` (2.0+) prints the file as Lima resolves it:
  `base` merged in, defaults filled in, `~` expanded. Size strings stay as
  written. `{{.Name}}` gets a made-up name, not the future VM's. The output includes
  `$LIMA_HOME/_config/default.yaml` and `override.yaml`, which `--set` can't
  undo.
- Lima's sizes are always binary: `10GB`, `10G` and `10 gib` are all 10 GiB
  (`core::sizes::parse`).
- Most of Lima's templates mount `~` read-only, so `base: template:ubuntu-lts`
  does too. `base: template:_images/ubuntu-lts` brings only the image.
- Lima refuses to run as root and panics without a passwd entry for its uid:
  the dev container creates a user with the host uid.
- x86_64 QEMU guests need UEFI firmware (`ovmf`), or the start fails with
  "could not find firmware".
- When the host agent dies, limactl's error is a generic `exiting, status=...`;
  the real cause is the last `fatal` line in `ha.stderr.log` (JSON lines).
  The app shows that instead.
- `limactl protect` refuses `limactl delete` with "instance is protected".
- `lima.yaml` rejects duplicate keys ("mapping key \"memory\" already defined")
  before any later syntax error, and an instance's file already has `images`,
  `cpus`, `memory` and `disk`. Tests that append a broken line must use a key
  the file doesn't have yet (`env: [`).
- A `firmware.images` location that doesn't exist does **not** fail a QEMU
  start: Lima falls back to the system firmware. A reliable boot failure is
  `vmOpts.qemu.cpuType.x86_64: no-such-cpu` (QEMU refuses it at once).

## Tauri (2.13)

- `tauri.conf.json` `version` must be a version or a path to a JSON file
  with a `version` field (package.json), not a plain text file.
- Tauri v2 on Linux needs WebKitGTK **4.1** (`libwebkit2gtk-4.1-dev`), not
  the 6.0 that Wails v3 uses.
- `TrayIconBuilder::icon_as_template` is deprecated; use `icon_templated`.
- A bare `data-tauri-drag-region` drags only when the click lands on that
  element itself; buttons and other controls inside it still click. Use
  `"deep"` to make the whole subtree drag.
- `WebviewWindow::set_zoom` is the whole-page zoom (WKWebView `pageZoom`,
  WebKitGTK zoom level). It changes `devicePixelRatio` and `innerWidth`; native
  chrome (traffic lights, menus) doesn't scale, so CSS beside it divides by
  `--zoom`.

## react-resizable-panels (4.24)

- Sizes take units: numbers and `"232px"` are pixels, bare strings are
  percentages. `groupResizeBehavior="preserve-pixel-size"` keeps a sidebar's
  width when the window resizes.
- Save sizes from `onLayoutChanged` only when `meta.isUserInteraction`: the
  library also reports squeezes from a narrow window, which must not be saved.
- Double-click resets a panel to its `defaultSize`. When `defaultSize` is the
  saved size, set `disableDoubleClick` and reset by hand with `resize()`.
- It `preventDefault`s `pointerdown` in its hit area, which suppresses the
  `mousedown` Tauri's drag region listens for, so a handle beside a drag
  region doesn't move the window.

## ghostty-web (0.4.0)

- It inlines its WASM as a data URL, `fetch`es it, then compiles it, so the
  CSP needs `connect-src data:` as well as `script-src 'wasm-unsafe-eval'`.
- Cmd+click on a link calls `window.open`, which a Tauri webview ignores.
  `src/lib/shells.ts` routes http(s) URLs to the `open_url` command.
- Its renderer reads `devicePixelRatio` once, when the terminal is made. After
  a zoom it draws blurry unless `term.renderer.devicePixelRatio` is updated;
  its next frame then resizes the canvas. `src/lib/shells.ts` watches the
  ratio with `matchMedia`.
- It draws on a canvas: read text with
  `term.buffer.active.getLine(y).translateToString(true)`, not from the DOM.
- `\x1b[?1049l` (leave the alternate screen) also restores the saved cursor.
  Sent on the normal screen, it moves the cursor up and new output overwrites
  the scrollback. Check `term.buffer.active.type === "alternate"` first.
- A terminal that is moved between views (to keep its scrollback) must be
  detached only by the attach that still owns it. React's dev-mode double
  effects otherwise let an older cleanup remove the terminal from the view
  while its buffer still looks fine to tests.

## macOS signing

- `security import` guesses the format from the file extension. A `.p12`
  written to a `mktemp` file fails with "Unknown format in import" before the
  password is checked; pass `-f pkcs12`.

## Tests

- tauri-driver needs `WebKitWebDriver` (`webkit2gtk-driver`) and a display;
  the dev container runs Xvfb. Keep `LIMA_HOME` short: Lima's unix socket
  paths are length-limited.
- WebKitWebDriver ignores the webview's zoom: element clicks and pointer
  actions land at unzoomed CSS px, so at 125% they miss (pointer coordinates
  times the zoom would hit). `e2e/app/run.sh` starts each suite at 100%, and the
  zoom test returns there.
- WebKitWebDriver's `getText()` leaves out spans with `overflow: hidden`
  (`truncate`), such as the detail rows' values. The e2e helpers read
  `innerText` through `executeScript` (`textOf` in `e2e/app/driver.mjs`).
- WebDriver can't drive native file dialogs. Tauri's calls go through
  `window.fetch`, so `answerFileDialog` in `e2e/app/driver.mjs` answers just
  the dialog's call; `__TAURI_INTERNALS__.invoke` itself can't be replaced.
- The fake backend's jobs take a few hundred ms; under CPU load a Playwright
  test can miss the in-progress state. Tests that look at a running job call
  `__fake.hold()` first and `__fake.release()` after.
- CodeMirror auto-indents typed newlines, so e2e edits to YAML change single
  lines at the end of the document instead of typing whole blocks.
- `e2e/dev.sh` joins its arguments into one `bash -lc "$*"`, so
  `e2e/dev.sh bash -c 'cargo fmt --check && cargo test'` runs `bash -c cargo`
  (cargo prints its help and exits 0), then `cargo test`: the first command
  is skipped silently. Pass a chain as one string, `e2e/dev.sh 'cargo fmt --all --check && cargo test --workspace'`, or
  one command per call.
- CI runs `e2e/app/run.sh` on the runner itself, not in `e2e/dev.sh`'s
  container: building the image took three minutes a run and threw away the
  cargo cache. A new system package for the e2e suite goes in both
  `e2e/Dockerfile` and the e2e job's apt step; Lima and tauri-driver versions
  are read from the Dockerfile's `ARG`s. The job runs on `ubuntu-24.04`, the image's base:
  on `ubuntu-latest` (26.04) WebKitWebDriver is `webkitgtk-webdriver`, not
  `webkit2gtk-driver`.
- The disk on the dev machine is tight: debug builds use line tables only
  (`[profile.dev]` in Cargo.toml), and test VMs use `template:alpine` with
  1 CPU, 1 GiB and 3 GiB of disk.
