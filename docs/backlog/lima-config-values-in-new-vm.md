# New VM can't undo what Lima's own config files add

**Status: open**

## Problem

Lima merges `$LIMA_HOME/_config/default.yaml` and `override.yaml` into every VM, after `--set`. With
a mount in `default.yaml`, New VM sends `.mounts = []` and the VM still gets the folder. With `cpus`
in `override.yaml`, a CPU count typed in the form is ignored. For a YAML file the form even shows
that mount or value as if it came from the file, so removing it there does nothing.
Seen with limactl 2.3.0.

## Idea

Notice the two files, and say in the form which values they set.

Found by the review of `docs/shapes/2026-12-20-1807-create-from-yaml.md`.
