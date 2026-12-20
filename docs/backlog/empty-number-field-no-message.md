# An empty or fractional number field has no message

**Status: open**

## Problem

Clear CPUs in New VM, or type 2.5. `NumberInput` gives `NaN` (`null` over IPC) or a fraction, which
the Rust side can't read into `cpus: u32`, so `check_create_form` fails and its error is dropped
(`src/components/CreateDialog.tsx`). The last good check stays: Create VM is enabled, and pressing it
shows a raw IPC error. Edit catches the failure but shows no message for it.

## Idea

Check for a whole or finite number in the page before calling the backend, with a field error like
the others ("Enter a number.").

Found by the review of `docs/shapes/2026-12-20-1807-create-from-yaml.md`.
