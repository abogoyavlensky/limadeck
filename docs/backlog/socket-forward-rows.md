# Socket forward rows like docker.sock are cut off and unexplained

**Status: open**

## Problem

An instance made from Lima's `docker` template has the rule
`guest /run/user/501/docker.sock → ~/.lima/<name>/sock/docker.sock` in its
Port forwards card. The owner asked what it means: it forwards the rootless
Docker socket in the guest to a file on the host, which is how the `docker`
CLI on the host reaches the daemon (`docker context create lima --docker
host=unix://…/sock/docker.sock`).

The row doesn't say any of this. It renders like a TCP rule (`Detail.tsx`,
the Port forwards section, a `Row` with the guest side as the label), the
host path is truncated with an ellipsis in a narrow column (`Row`'s value is
`truncate`), and the word "guest" in front of a path reads oddly. The fake
backend's `docker` instance has the same rule, so `npm run dev` shows it.

## Proposed fix

- Label socket rules as sockets (the guest side starts with `/`), and show the
  full host path on hover (`title`) or with a copy button.
- When the path ends in `docker.sock`, add a one-line hint with the
  `DOCKER_HOST=unix://…` or `docker context create` line to copy.

Notes for whoever picks this up:

- Do it with or after `docs/backlog/live-port-forwards.md`: both change how
  the card's rows look, and runtime forwards will add another kind of row.
- `PortForward` (`core/src/instance.rs`) flattens the rule into two strings;
  a `kind` field (tcp or socket) is cleaner than re-detecting the slash in
  the UI.

Small: a field in `core/`, the fake's mirror, and the row in `Detail.tsx`.

## Origin

The discussion behind `docs/shapes/2026-12-05-2327-sidebar-mounts-edit-start.md`
(2026-12-05). The shape left it out (a non-goal) because the owner chose only
the copy fix for port forwards.
