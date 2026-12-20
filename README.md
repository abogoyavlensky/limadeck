<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" alt="LimaDeck" width="128" height="128">
</p>

<h1 align="center">LimaDeck</h1>

A desktop app for [Lima](https://lima-vm.io) virtual machines on macOS: see
every instance and its status, start and stop them with live output, create
VMs from Lima's templates, edit them with a form or as YAML, open a shell in
LimaDeck's built-in terminal (Ghostty's engine) or your own, and control
everything from the menu bar.

LimaDeck drives your own `limactl`. VMs keep running when you close or quit
the app, and anything you do with `limactl` in a terminal shows up in the
app right away.

![An instance's details](docs/screenshots/main.png)

<p>
  <img src="docs/screenshots/starting.png" width="49%" alt="Starting a VM with limactl's output streamed">
  <img src="docs/screenshots/edit-yaml.png" width="49%" alt="Editing the instance YAML, checked by limactl validate">
  <img src="docs/screenshots/terminal.png" width="49%" alt="A shell in the VM in LimaDeck's built-in terminal">
</p>

## Install

Requirements: a Mac with Apple silicon, macOS 13 Ventura or newer, and
[Lima](https://lima-vm.io/docs/installation/) 2.0 or newer.

With Homebrew:

```sh
brew install lima
brew install --cask abogoyavlensky/tap/limadeck
```

Or download `LimaDeck_X.Y.Z_aarch64.dmg` from the
[latest release](https://github.com/abogoyavlensky/limadeck/releases/latest),
open it, and drag LimaDeck to Applications. The app is signed and notarized.

LimaDeck checks for updates at launch and every six hours, and installs them
when you click Update.

## What it does

- **Instances:** each one's status (Running, Stopped, Broken, or what it is
  doing right now), directory, VM type, architecture, image, SSH address,
  CPUs, memory, disk, mounts and port forwards.
- **Start, stop, restart** with `limactl`'s output streamed into a panel under
  the instance as it runs. The output stays there after it finishes, a failure
  opens it with the host agent's log, and a stop that hangs offers Force stop.
- **Create** from a Lima template (or your own YAML file) with name, CPUs,
  memory, disk and mounts. A VM from a template mounts no host folders unless
  you add one. Your own file fills the form, mounts included, and only what you
  change there is sent.
- **Edit** CPUs, memory, disk and mounts with a form that shows the exact
  `limactl edit --set` it runs, or edit the whole `lima.yaml`, checked by
  `limactl validate` before it is saved. Saving a running VM restarts it;
  a stopped one starts after saving unless you uncheck "Start after saving".
- **Broken instances** show Lima's error and the way out: fix the YAML or
  delete the instance.
- **Delete** with the name typed to confirm. Protected instances are never
  deleted.
- **Open shell** in the built-in terminal: `limactl shell` in the window, one
  session per VM that keeps its scrollback while you look at other VMs, drawn
  by [ghostty-web](https://github.com/coder/ghostty-web) (Ghostty's terminal
  engine compiled to WebAssembly). Or choose Terminal, iTerm or Ghostty in
  Settings.
- **Menu bar:** every instance with its status and actions, Open at Login,
  and notifications when an action started there fails.

## Development

The app is [Tauri v2](https://tauri.app): a Rust backend (`src-tauri/`, with
the pure logic in `core/`) and a React frontend (`src/`). See
[AGENTS.md](AGENTS.md) for the commands, [docs/ROADMAP.md](docs/ROADMAP.md)
for the plan and product rules, and [docs/RELEASE.md](docs/RELEASE.md) for
releasing.

```sh
mise install          # rust and node at the pinned versions
npm install
npm run tauri dev     # the app with hot reload (macOS, or Linux with WebKitGTK)
npm run dev           # the UI alone in a browser, against a fake backend
```

## License

MIT
