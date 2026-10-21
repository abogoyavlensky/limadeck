# LimaDeck — Vision

LimaDeck is a desktop app for managing [Lima](https://lima-vm.io) virtual machines. It gives
Lima's headless, YAML-driven VMs a fast native-feeling UI and a menu bar presence, and grows
into a home for running AI coding agents in isolated sandboxes.

## Why

- Lima has no official GUI. The existing options are thin: a Qt-based `lima-gui` of unclear
  maintenance, an xbar menu bar plugin, and a Lima plugin inside Podman Desktop.
- Container desktops (Rancher Desktop, Podman Desktop, OrbStack) target Docker users, not people
  who manage Lima VMs directly.
- Commercial VM apps such as [VMPal](https://vmpal.com/) and Parallels focus on full desktop guests
  (display, GPU, Windows). Their agent story keeps the agent on the host and lets it drive the VM.
- Lima's strengths are different: free, open source, headless-first, configured by YAML files
  you can version and share. Its recommended agent setup is the reverse of VMPal's: the agent
  runs *inside* the VM and sees only the project directory you mount. No good GUI exists for that.

## Positioning

- **Is:** a manager for Lima VMs and, later, a launcher for agent sandboxes built on them.
- **Is not:** a Parallels/VMPal competitor. No guest display, GPU, or Windows-desktop features.
- **Is not:** a Docker Desktop replacement.

## Platforms

macOS (Apple silicon) is the primary platform. Linux is secondary. Windows is out of scope for
now: Lima's WSL2 driver is still experimental.

## Architecture

- **Tauri v2.** A Rust backend with a web frontend in the system webview.
- **`limactl` is the contract.** The backend calls `limactl` as a subprocess and reads its JSON
  output. It does not embed Lima as a library: the host agent must outlive the GUI, VZ needs a
  signed entitlement, and Lima's Go packages are not a stable API. Rancher Desktop, Colima, and
  Podman Desktop work the same way.
- **Live status without polling.** Watch `~/.lima/*/` for changes and parse the host agent's JSON
  events in `ha.stdout.log`.
- **Version check on launch.** Detect `limactl` and its version, and show an install hint
  (`brew install lima`) if it is missing.

Why Tauri over Go/Wails v3: since the app talks to `limactl` as a subprocess, Go would mostly buy
Lima's typed structs. Tauri brings a stable framework, a mature updater and code signing, and
the sidecar option. A Lima VM-driver plugin or other deep integration could still live in a
separate Go component later.

## Roadmap

### v1 — VM manager

- **List** instances with status (`Running`, `Stopped`, `Broken`, plus Broken's error details).
- **Detail view:** mounts (path, writable), port forwards, CPUs, memory, disk, VM type,
  architecture, SSH address.
- **Start / stop / restart** with streamed `--progress` output, and `ha.stderr.log` shown on failure.
- **Edit:** a form for common fields (CPUs, memory, disk, mounts) applied via
  `limactl edit --set`, plus an "Edit YAML" fallback. Offer a restart when the VM is running.
- **Delete** with name confirmation. `--force` for running VMs, and respect `limactl protect`.
- **Create from template:** a picker (`template:default`, `docker`, `ubuntu`, ...) plus name,
  CPUs, memory, disk, and mounts.
- **Open shell:** run `limactl shell <name>` in the user's terminal (Terminal, iTerm, Ghostty).
- **Menu bar:** running VMs with status, start/stop, and open shell.
- Block concurrent actions on an instance that is mid-start or mid-stop.

### v2 — Agent sandboxes

- **"Sandbox this folder":** pick a repo, choose an agent template (Claude Code, Codex, Gemini),
  choose a mount mode (read-only, read-write, or copy-in), and launch.
- **Review before write-back:** built on `limactl shell --sync`, which works on a copy and writes
  changes back on exit. Show a diff of what the agent changed and let the user approve it.
- **Secrets panel:** choose which env vars or API keys enter the VM, wrapping `--preserve-env`
  and `LIMA_SHELLENV_ALLOW` / `LIMA_SHELLENV_BLOCK`.
- **Disposable sessions** that auto-delete or reset afterwards, plus warm templates for fast startup.
- **"Sandbox here"** from the menu bar, and notifications when an agent session finishes or fails.

### Later

- One-click registration of `limactl mcp serve` with agents, for the agent-on-host model.
- Checkpoint before an agent run, using snapshots or clones.
- A network egress allowlist for sandboxes. Lima doesn't provide one, so it would need a proxy
  or firewall rules set up during provisioning.
- Embedded terminal (xterm.js), template gallery, extra disks, clone, rename.

## Open questions

- Use the user's Homebrew `limactl` or bundle a pinned one as a Tauri sidecar? Current lean: the
  user's install, with a version check.
- Does `limactl snapshot` work with the VZ driver, the macOS default? If not, use
  `limactl clone` of a stopped instance for checkpoints.
- Exact `limactl list --json` format: one JSON object per line rather than an array? Does it
  include the resolved config?
- Exact `--sync` semantics: which directory, how conflicts are handled, and how confirmation works
  without a TTY.
- Frontend framework for Tauri (React, Svelte, Solid, ...).
