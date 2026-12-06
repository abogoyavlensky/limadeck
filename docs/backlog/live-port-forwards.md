# Port forwards don't show the ports Lima forwards at runtime

**Status: open**

## Problem

A user starts a server on a port in the guest, reaches it from the host, and
doesn't see it in the instance's Port forwards card. The card lists only the
rules in the config: `config.portForwards` from `limactl list --json`, parsed
in `core/src/instance.rs` (`RawPortForward::into_port_forward`). Lima forwards
the ports the guest opens by itself, at runtime, and those are never in the
config. Since the 2026-12-05 shape the card says so ("Other ports opened in
the guest are forwarded to localhost automatically"), but it can't say which.

Everyone with a running VM hits this: it is the normal way to use Lima.

## Proposed fix

Read the forwards from the host agent's events. The host agent writes JSON
lines to `<instance>/ha.stdout.log`, and Lima 2.3 has a `status.portForward`
event with `type` (`forwarding`, `not-forwarding`, and probably a stop or
failure type), `protocol`, `guestAddr` and `hostAddr`. These field names were
found in the limactl 2.3 binary in the dev container (`strings limactl`), not
yet in a real log. The `exiting, status={... PortForward:<nil> ...}` line in
`core/tests/fixtures/start-failed.txt` shows the same field.

Replay the file for each running instance on refresh and keep the forwards
that are on: a `forwarding` event adds one, a later stop event for the same
address removes it. The watcher already refreshes when `ha.stdout.log`
changes (`src-tauri/src/watcher.rs`, `RELEVANT`), so the card would update
live with no polling. Show them as "Active" rows, e.g. `:8080 →
localhost:8080`, maybe opening the URL on click, apart from the config rules.

Notes for whoever picks this up:

- The owner runs limactl **2.1.1**. First capture a real `ha.stdout.log` from
  2.1 and from 2.3 with a port opened and closed, and commit both as fixtures
  in `core/tests/fixtures/`. If 2.1 has no `portForward` events, the fallback
  is the host agent's text lines `Forwarding TCP from … to …` / `Stopping
  forwarding TCP from …` in `ha.stderr.log` (the `Not forwarding TCP` lines
  are already in `start-ok.txt`).
- Check whether the host agent truncates `ha.stdout.log` on each start; if it
  appends, replay only from the last start.
- Parse in `core/` as a pure function with fixture tests, and mirror the new
  field in `src/lib/fake.ts`.
- Rejected: running `ss -tln` through `limactl shell`. That means polling
  over SSH.

About a parser and its fixtures in `core/`, a field on `Instance`, and a
section in `Detail.tsx`.

## Origin

The discussion behind `docs/shapes/2026-12-05-2327-sidebar-mounts-edit-start.md`
(2026-12-05). The owner chose only the copy fix for now; this is the deferred
part.
