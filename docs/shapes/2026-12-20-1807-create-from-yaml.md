# Shape: a VM from your own YAML is the VM the file describes

**Status: in progress on `shape/create-from-yaml` · 4/4** · base `95475c3` · 2026-12-20

Origin: the landing page discussion on 2026-12-20. The page leads with "Bring your own YAML", and
checking that claim showed that the app replaces part of the file.

## Why

New VM → "Use a YAML file…" creates the VM with the form's 4 CPUs, 4 GiB, 100 GiB and no mounts,
whatever the file says: the form never reads the file, and `create_expression` always sets all four
(`core/src/edit.rs:90`). A file asking for 8 CPUs and the project folder silently gets neither.

## Items

1. [x] **The form shows what the file asks for.** Picking a YAML file fills CPUs, memory, disk and
   mounts with the values Lima resolves for it, including those from its `base` templates and Lima's
   defaults, read with `limactl template yq`. A line under the title says the values come from the
   file. Paths in the home folder show as `~/…`. A name the user typed stays.
2. [x] **Only what the user changes is sent.** With a file, `limactl create` gets a `--set` naming
   just the fields that differ from the file's values, and no `--set` when nothing does. Everything
   else in the file (ports, provisioning, mount options) reaches Lima untouched. Lima's templates
   keep their behaviour: every field is set and nothing is mounted.
3. [x] **Reading the file is visible, and a bad file says why.** While Lima reads the file the
   dialog says "Reading dev.yaml…" and Create VM is disabled; the user can cancel, pick a template
   or pick another file, and a late answer for an earlier pick is ignored. If Lima can't load the
   file, "Lima can't load dev.yaml" and Lima's own message replace the form until the user picks a
   file again or a template.
4. [x] **The landing page promises it.** The YAML section of `landing/` says you get the VM the file
   describes, `dev.yaml` asks for 6 CPUs, 8 GiB and a mount, and the drawn dialog, the hero demo and
   its `limactl create` line show those values.
   > Deviation: `dev.yaml` uses `base: template:_images/ubuntu-lts`, because `template:ubuntu-lts`
   > would also mount the home folder.

> Deviation: mount paths are shortened to `~` when they are loaded or picked, no longer on every
> keystroke, in New VM and Edit. Typing `/Users/meow` used to turn into `~ow` in Edit.

## UX principles

- The user sees every folder a file would share with the VM before creating it, including ones
  inherited from a base template (most of Lima's mount `~` read-only), and can remove it there.
- Choosing a different source replaces the sizes and mounts with that source's. Going from a file
  back to a template restores the new-VM defaults; switching between templates keeps edits, as today.
- Errors look like the dialog's other errors. Everything fits the smallest window at 175%.

## Decisions

- **`limactl` resolves the file**: `limactl` is the contract, and only it knows `base`, defaults and
  units. The alternative, sending only edited fields without filling the form, would keep showing
  wrong numbers.
- **The file's mounts are kept, inherited ones too**: it is what `limactl create FILE` does, and the
  form makes them visible. The "no mounts by default" rule stays for templates.
- **A value counts as changed when it differs from what the form was filled with**, so rounding never
  sends anything: 1300MiB shows as 1.3 GiB and stays 1300MiB. Sizes read as Lima reads them, where
  `10GB`, `10G` and `10GiB` are all 10 GiB.
- **The form checks only what the user changed in a file's values.** Lima accepts 256 MiB of memory
  or one folder mounted twice; a form that refused them would block a file that works.
- **`create` runs on the file's path**, as now, so a file edited after picking is used as it is then,
  plus the user's changes.

## Non-goals

- Filling the form from Lima's templates, or keeping their mounts.
- Editing the YAML in the New VM dialog, or drag and drop of a file.
- Keeping a mount's extra options (`mountPoint`, 9p, sshfs) when the user changes the mounts list:
  the form only knows location and writable, the same as Edit today. Goes to the backlog.
- Resolving `{{.Name}}` in a file's mount paths: Lima fills it in before the VM has its name, so the
  form shows a wrong path. It reaches Lima only if the user changes the mounts list.
- Publishing the landing page.

## Open

- The wording while reading and above Lima's message, and the new command's name.
- How the UI tests pick a file: the native dialog exists only in the app, so the fake needs a stand-in.

## Exit criteria

- **Check**: what CI runs (`.github/workflows/ci.yml`): `npm run lint`, `npx tsc -b`, `npm test`,
  `npm run build`, `cargo fmt --all --check`, `cargo clippy --workspace --all-targets -- -D warnings`
  and `cargo test --workspace` (through `e2e/dev.sh` on Linux), `bash scripts/test-release.sh`.
- **Tests**: core tests beside the code for reading Lima's answer (sizes in GiB, MiB and GB, mounts)
  and for the create expression with a file (nothing changed, one field, mounts emptied).
- **End to end**: `npm run e2e:ui` specs for filling the form, the command with and without changes,
  the reading state, a late answer, a bad file and going back to a template.
  `e2e/dev.sh e2e/app/run.sh`: in the real app, a VM from a file keeps its CPUs, mount and port, and
  a changed field wins. The landing page is clicked through in a browser at desktop and phone sizes.
- **Review**: `panel-review`, focused on each checkpoint and full on the whole branch at the end,
  with no gating findings left. Look closely at stale answers and at what `--set` contains.
- **Owner checks (Mac)**: pick a real YAML file in the native dialog and create the VM.

## Result

_Filled in by `impl`: what shipped, deviations from this shape, owner checks still to do, follow-ups
(with backlog paths), and one line on what this shape could have said better._
