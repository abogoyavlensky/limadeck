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

## Tests

- tauri-driver needs `WebKitWebDriver` (`webkit2gtk-driver`) and a display;
  the dev container runs Xvfb. Keep `LIMA_HOME` short: Lima's unix socket
  paths are length-limited.
- WebKitWebDriver's `getText()` leaves out spans with `overflow: hidden`
  (`truncate`), such as the detail rows' values. The e2e helpers read
  `innerText` through `executeScript` (`textOf` in `e2e/app/driver.mjs`).
- The fake backend's jobs take a few hundred ms; under CPU load a Playwright
  test can miss the in-progress state. Tests that look at a running job call
  `__fake.hold()` first and `__fake.release()` after.
- CodeMirror auto-indents typed newlines, so e2e edits to YAML change single
  lines at the end of the document instead of typing whole blocks.
- The disk on the dev machine is tight: debug builds use line tables only
  (`[profile.dev]` in Cargo.toml), and test VMs use `template:alpine` with
  1 CPU, 1 GiB and 3 GiB of disk.
