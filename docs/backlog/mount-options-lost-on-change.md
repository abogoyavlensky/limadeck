# Changing the mounts list drops a mount's other options

**Status: open**

## Problem

A YAML file can give a mount a `mountPoint`, or `sshfs`, `9p` and `virtiofs` options. The New VM and
Edit forms know only the location and whether it is writable, and a change to any mount sends the
whole list (`.mounts = [...]`, `mounts_json` in `core/src/edit.rs`). Removing one mount therefore
resets the options of the others, and the form doesn't say so. An unchanged list is never sent.

## Idea

Send changes per mount (`del(.mounts[1])`, `.mounts[0].writable = true`), or carry the unknown keys
through the form. Until then, the YAML editor keeps everything.

From `docs/shapes/2026-12-20-1807-create-from-yaml.md`.
