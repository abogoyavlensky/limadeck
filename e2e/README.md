# Tests that need more than a browser

- `ui/`: Playwright tests of the frontend against the fake backend
  (`src/lib/fake.ts`). `npm run e2e:ui`.
- `app/`: end-to-end tests of the real app. The app binary (a debug build
  with the frontend embedded) runs under Xvfb, Selenium drives it through
  `tauri-driver` and `WebKitWebDriver`, and every action goes to real
  `limactl`, which boots real VMs under QEMU with KVM. They cover the
  roadmap's "done when" checks that can run on Linux: live status from
  terminal changes, create, start, stop, restart, two instances driven at
  once, the edit form (stopped, Save and start, and Save and restart on a
  running VM), the
  YAML editor, Broken instances, a failed start, the built-in terminal
  (`limactl shell` in a PTY: a command and its reply, exit, Reconnect, the VM
  stopping under it), delete, and the missing-Lima screen. Force stop,
  protected instances, deleting a running VM and the external terminals are
  covered only by the UI tests against the fake backend. Set `E2E_SHOTS=<dir>`
  (under `/work` to see them on the host) to save screenshots of the real
  terminal.

`dev.sh` runs a command in the dev container defined by `Dockerfile`
(WebKitGTK 4.1, webkit2gtk-driver, Xvfb, QEMU, OVMF, Lima, Rust, Node). The
container runs as your uid (Lima refuses root) with `/dev/kvm` passed
through:

```sh
e2e/dev.sh e2e/app/run.sh          # build, then run the end-to-end suite
SKIP_BUILD=1 e2e/dev.sh e2e/app/run.sh
e2e/dev.sh                          # a shell inside
e2e/dev.sh stop
```

The macOS-only parts (the overlay title bar, the menu bar icon, opening
Terminal/iTerm/Ghostty, signing, notarization) can't run here. Their logic
is unit-tested in `core/` and they are checked on a Mac (see
docs/RELEASE.md for the release checks).
