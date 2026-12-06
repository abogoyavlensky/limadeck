# Shape: Instances below the traffic lights, no default mount, start after saving

**Status: done: https://github.com/abogoyavlensky/limadeck/pull/5** · base `f32270b` · 2026-12-05

Origin: a discussion on 2026-12-05 about five screenshots from the owner's Mac: the Instances
row beside the traffic lights, a port opened in the guest that the Port forwards card doesn't
show, an unexplained docker.sock row, the `~` mount that New VM adds by default, and no way to
start a stopped VM after editing it.

## Why

The Instances label and + are cramped next to the traffic lights. The Port forwards card makes
users think their ports aren't forwarded: it lists only config rules, and the sentence about
automatic forwarding disappears as soon as there is one rule, such as the docker template's
socket. New VMs share the user's whole home folder unless they remember to remove it. Editing a
stopped VM ends with a second click on Start.

## Items

1. [x] **Instances and + sit below the traffic lights.** On macOS the top of the sidebar is an
   empty drag band as tall as the traffic lights' row (38 physical points, CSS px ÷ zoom), and
   the Instances row is a normal row under it, aligned with the instance rows; it still drags
   the window. The + button is a plain 26px button again. Linux is unchanged. The ROADMAP's
   Design and Window chrome rows say Instances is below the traffic lights.
2. [x] **The Port forwards card always says that guest ports are forwarded automatically.**
   With no rules it reads "Ports opened in the guest are forwarded to localhost automatically."
   With rules, the rows come first and the line under them says "The rules above come from the
   instance's config. Other ports opened in the guest are forwarded to localhost
   automatically." It wraps in a narrow column. The fake docker instance now has the docker
   template's socket rule, so the case from the owner's screenshot is covered.
3. [x] **New VM starts with no mounts.** The Create form opens with an empty Mounts list, and
   the VM is created with `.mounts = []`. Both defaults (the form's and
   `core::edit::Fields::new_vm`) are empty and point at each other. An empty list shows "No host
   folders are mounted." above "+ Add mount", in Create and Edit.
   > Deviation: the empty-list line already existed in `MountsEditor`; it was kept as it is.
4. [x] **"Start after saving" when editing a stopped VM.** When the VM is stopped, a checkbox
   replaces the "Changes take effect at the next start" hint on the left of the editor footer.
   It is checked each time the editor opens and keeps its state when switching between Form
   and YAML; while it is checked the button says "Save and start", and the save and the start
   run as one job (`SaveAndStart`, "Starting…", the host agent's log on failure). A running VM
   is unchanged, and a Broken one keeps the hint and a plain Save.

## UX principles

- Save and start behaves like Save and restart does today: the instance shows "Starting…" in
  the sidebar and header, the output streams into the instance's output panel, and the other
  actions wait.
- If the start fails, the edit is still saved. The failure looks like a failed Start from the
  header, including the tail of the host agent's log (`actions.rs:155` adds it only for start
  actions, so the new action must be one of them).
- The checkbox matches Create's "Start after creating" (same `Checkbox`, same place in the
  footer). Everything else matches the existing screens, and every layout still fits the
  smallest window at 175%.

## Decisions

- **Only the copy fix for port forwards**: the owner chose it over showing live forwards for
  now.
- **Checked by default, not remembered**: the owner wants it on. It resets each time the editor
  opens, like Create's checkbox, so nothing new is saved in `settings.json`.
- **Start is one more step in the same job**, after the edit or YAML write, like the running
  case already chains stop → edit → start (`commands.rs:244`, `:276`). `save_edit` and
  `save_yaml` take the flag; the fake backend mirrors it.
- **No mount means `.mounts = []`**, not dropping the key: Create already replaces the
  template's mounts with the form's list, so an empty list means no mounts with every template.
- **This reverses item 5 of the zoom-and-sidebar shape** (`2026-12-04-2329`): the owner tried
  the traffic-light row on their Mac and prefers the row below.

## Non-goals

- Showing ports that are forwarded right now. Lima's host agent logs them as `portForward`
  events in `ha.stdout.log` (field names confirmed in limactl 2.3; the owner runs 2.1.1, which
  is unchecked). It was discussed and deferred.
- Changing how socket rows like docker.sock look (a "socket" label, the full path on hover, a
  Docker hint). That belongs with the live forwards work.
- Remembering the "Start after saving" choice, or offering it for a running VM.
- A setting for the default mounts of new VMs.
- Bringing back the logo or app name in the sidebar.

## Open

- The exact wording of the port forwards sentence, and whether it sits above or below the
  rules.
- The exact empty-mounts line (Detail's card already says "No mounts").
- The new action's name (for example `SaveAndStart`) and its transient label ("Starting…").

## Exit criteria

- **Check**: what CI runs (`.github/workflows/ci.yml`): `npm run lint`, `npx tsc -b`,
  `npm test`, `npm run build`, `cargo fmt --all --check`,
  `cargo clippy --workspace --all-targets -- -D warnings` and `cargo test --workspace` (through
  `e2e/dev.sh` on Linux), plus `bash scripts/test-release.sh`.
- **Tests**: core tests for `Fields::new_vm` (no mounts) and the create expression with an empty
  list, beside the existing ones in `core/src/edit.rs`. Any new action label goes in
  `core/src/commands.rs`'s tests. The fake backend (`src/lib/fake.ts`) mirrors the start flag
  for both saves.
- **End to end**:
  - `npm run e2e:ui` (`e2e/ui/app.spec.ts`): the Create form opens with no mounts and shows the
    empty line; on a stopped VM the edit footer shows the checked box and "Save and start",
    which starts the VM; unchecking gives "Save" and leaves it stopped; the running case still
    shows "Save and restart" without the box; Port forwards shows the sentence next to a rule.
    Update existing specs that click "Save" on a stopped VM.
  - `e2e/dev.sh e2e/app/run.sh`: the real-app suite still passes. It removes the default mount
    in Create (`lima.test.mjs:103`) and clicks "Save" on stopped VMs (`:130`, `:152`, and
    others), so those steps change. Prove Save and start once against real Lima, for example
    by starting the VM in the "running VM saved from the form" test that way instead of with
    the header's Start.
  - Re-render the screenshots (`SHOTS=<dir> npx playwright test shots`) and update `main`,
    `starting`, `edit-yaml` and `terminal` in `docs/screenshots/`, since the sidebar header
    moved.
- **Owner checks (Mac)**: the Instances row sits below the traffic lights with no overlap at
  75%, 125% and 175%, and the band above it still drags the window; Save and start on a real
  stopped VM.

## Result

**Shipped.** On macOS the sidebar starts with an empty drag band for the traffic lights, and
Instances with its + button is the row below it. The Port forwards card always says that ports
opened in the guest are forwarded to localhost automatically; with rules it says the rows are
the config's rules. New VMs start with no mounts. Editing a stopped VM offers "Start after
saving", checked each time the editor opens; checked, "Save and start" saves and starts the VM
in one job.

Built as a `SaveAndStart` action (`core::commands`, labels in `format.ts`), a `start` flag on
the `save_edit` and `save_yaml` commands and their fake mirrors, the footer in `EditView.tsx`,
an empty `Fields::new_vm` and Create default, and the sidebar band in `Sidebar.tsx`. ROADMAP:
the Design and Window chrome rows, the "Saving a running VM restarts it" rule (now covering
Save and start) and the Create item (no default mounts).

**Deviations**
- Item 3: the empty-mounts line already existed ("No host folders are mounted.") and was kept.
- Item 4: a Broken instance's YAML editor keeps the hint and a plain Save; the checkbox is
  only for Stopped. A failed Save and start is titled "The save and start did not finish" (the
  edit or the start may have failed). Unlike a failed Start, the header offers Start and Edit
  YAML but no "Try again", the same as a failed Save and restart; the host agent's log is
  shown as for a Start.
- The shots spec also renders `edit-stopped` (the new footer).

**Verified**
- Check: `npm run lint`, `npx tsc -b`, `npm test`, `npm run build`, `cargo fmt --all --check`, clippy and
  `cargo test --workspace` (dev container), `bash scripts/test-release.sh`.
- `npm run e2e:ui`: 29 pass, with new specs for the sidebar band (macOS below 38 physical
  points, Linux at the top), the port forwards sentence with and without rules (the docker
  socket case), Create with no mounts, and Start after saving (default, uncheck, kept across
  Form/YAML, reset on reopen, Save and start reaching Running, no checkbox when running).
- `e2e/dev.sh e2e/app/run.sh`: 14/14 against real Lima, including create with no default mount
  and a new "Save and start boots with the change" test that replaces the header's Start, and
  1/1 without Lima.
- Looked at the re-rendered screenshots (`main`, `edit-stopped`, `create`, `edit-yaml`).
- Codex reviewed each checkpoint and the whole branch: no findings.

**Owner checks (Mac)**
- The Instances row sits below the traffic lights with no overlap at 75%, 125% and 175%, and
  the band above it drags the window.
- Save and start on a real stopped VM.

**Follow-ups** (the deferred parts of the discussion): `docs/backlog/live-port-forwards.md` and
`docs/backlog/socket-forward-rows.md`. `docs/backlog/` is new; AGENTS.md describes it.

**Lessons** added to `docs/KNOWLEDGE.md`: `e2e/dev.sh` joins its arguments into one
`bash -lc`, so `e2e/dev.sh bash -c '…'` silently runs only part of the chain.

**What the shape could have said better:** that `MountsEditor` already had an empty-list line,
and what a Broken instance's footer should do.
