# Shape: Zoom, a bigger default and a resizable sidebar

**Status: in progress on `shape/zoom-and-sidebar` · 5/6** · base `32e307c` · 2026-12-05

Origin: a discussion on 2026-12-04 that started from four requests: drop the logo and name from
the sidebar's top corner, make text and elements bigger by default, add zoom with keyboard
shortcuts, and let the user resize the sidebar. Rebased on 2026-12-05 onto master with the
output panel (#2, `docs/plans/2026-12-04-2237-output-panel.md`).

## Why

On the owner's screen the app feels small: the UI uses macOS's native 13px body size, and
every size is a hard-coded px value (about 213 of them), so nothing can be scaled. The sidebar
is fixed at 232px. The logo row in the sidebar uses space
without telling the user anything that the menu bar doesn't already tell them.

## Items

1. [x] **A bigger window by default.** The window opens at 1280×820 and can't be made smaller
   than 980×620: at 125% that is about 1024×656 and 784×496 CSS px, so every layout keeps
   today's room. The Linux e2e suite's 1400×900 Xvfb screen still fits.
2. [x] **The whole UI zooms, and the default is 125%.** The webview zooms natively, so the
   terminal and the YAML editor scale with everything else. When the pixel ratio changes, the
   terminal takes the new one and redraws sharp. The steps are 75, 90, 100, 110, 125, 150 and
   175%. The level is saved in `settings.json` and applied at launch before the page loads; a
   settings file without one, or with an odd value, gets 125% or the nearest step.
3. [x] **Zoom from the macOS menu.** A new View menu has Zoom In (⌘=), Zoom Out (⌘−) and Reset
   Zoom (⌘0, back to 125%). The page catches ⌘+ (Shift+=), which a menu item can't also carry.
   It also stops the menu's keys from reaching the terminal and the editor, so the menu still
   gets them while those have focus. At the top and bottom steps the items do nothing.
4. [x] **The same shortcuts on Linux and in the browser dev server.** Ctrl+=, Ctrl++, Ctrl+−
   and Ctrl+0 (Cmd in a browser on a Mac) do the same as the menu, through the same backend
   command and saving, and the shell never sees them. The fake backend only records the level
   and keeps it across reloads, so the UI tests check levels, not pixels.
5. [x] **No logo or name in the sidebar; Instances sits at the top.** The "Instances" label and
   its + button are the first row. On macOS the row shares the traffic lights' band: its
   height and left inset are in physical points (CSS px divided by the zoom), and the + button
   shrinks so it never overflows the band at 175%. The row drags the window; the button
   doesn't. The 44px logo in the "No VMs yet" view stays.
   > Deviation: the label is "Reset Zoom" (an Open item), because "Actual Size" suggests 100%.
6. [ ] **Resize the sidebar by dragging its right border.** The cursor changes over the
   border. The width stays between 180 and 400 CSS px, and the main pane never gets narrower
   than about 360 CSS px. Double-clicking the border resets it to 232. Only a drag or reset
   saves the width (in `settings.json`, on release); a small window or high zoom may squeeze
   the sidebar for a while without overwriting the saved width, and it returns once there is
   room. The width is in CSS px, so it scales with zoom. The handle looks like the output
   panel's top edge: an 8px hit area with a thin `busy-soft` line on hover.

## UX principles

- Zoom is a whole-window setting, like in a browser. There is no on-screen zoom indicator; the
  menu shows the shortcuts.
- Native window chrome (the traffic lights, the menu bar) never moves when you zoom; everything
  in the page lines up with it at every level.
- Dragging the resize border must never move the window: the handle sits outside every
  `data-tauri-drag-region`. Using the keyboard on the handle (the arrow keys) is a bonus if the
  library provides it.
- If saving fails, handle it the same way the terminal choice in Settings does. The zoom or
  width you just set stays for this run either way.
- Everything else matches the existing screens. The layouts must still work at 175% at the
  smallest window size; wrapping header actions are fine, overlapping or clipped controls are
  not. That includes the output panel: its 120px minimum and the 160px of cards it keeps
  above it must still fit at 980×620 and 175% (about 354 CSS px tall).

## Decisions

- **Webview zoom, not a rem rewrite**: it scales the canvas terminal and CodeMirror too, and it
  doesn't touch 213 px values. The owner wants the app bigger on their own screen, not a new
  type scale.
- **125% is the default level, not a new 100%**: one number answers both "bigger by default"
  and "zoom", and Reset Zoom returns to it.
- **Not Tauri's `zoomHotkeysEnabled`**: its steps are 20%, it doesn't save the level, and it
  gives no menu.
- **One saved setting, held in the backend**: zoom and sidebar width go in `settings.json` next
  to the terminal choice, so Rust can apply them before the first paint. Not localStorage.
- **A library for the resize handle**: react-resizable-panels v4 if it takes pixel sizes
  (`"232px"`); otherwise allotment, which works in pixels from the start. Don't use percentages:
  the sidebar must not grow with the window. The output panel's hand-written vertical resize
  (`OutputPanel.tsx`) stays as it is.
- **The window is bigger rather than cramped**: at 125%, the old 780px minimum would leave the
  main pane about 390 CSS px, and the 820px Create dialog would be squeezed.

## Non-goals

- Converting px to rem, or changing design C's type scale.
- Zoom controls in Settings, a percentage indicator, or zooming with pinch or Ctrl+scroll.
- Collapsing or hiding the sidebar, or snapping it to sizes.
- Moving the output panel's resize to the library, or saving its height: its plan keeps the
  height in memory on purpose.
- Remembering the window's size and position between launches.
- Different zoom levels per screen or per view (for example, a separate terminal font size).

## Open

- The exact label for "Reset Zoom" ("Actual Size" is the macOS word, but it suggests 100%).
- Whether the + button is a little smaller in the traffic-light row.
- Whether the macOS menu changes zoom in Rust directly or sends it through the page, as long as
  the menu and the Linux shortcuts share one source of truth.

## Exit criteria

- **Check**: what CI runs. `npm run lint`, `npx tsc -b`, `npm test`, `npm run build`,
  `cargo fmt --all --check`, `cargo clippy --workspace --all-targets -- -D warnings` and
  `cargo test --workspace` (in `e2e/dev.sh` on Linux), plus `bash scripts/test-release.sh`.
- **Tests**: zoom stepping (next and previous step, the ends, reset) and the width limits are
  pure functions with unit tests: in `core/` if Rust uses them, otherwise vitest beside the
  file. New settings fields keep `#[serde(default)]`, with a test that an old `settings.json`
  loads, and a round-trip test that the zoom level and width are saved and loaded. New commands go in `generate_handler!` and have a mirror in `src/lib/fake.ts`; any
  webview API the page calls gets its permission in `capabilities/default.json`.
- **End to end**:
  - The fake backend keeps nothing across reloads today. It gains `sessionStorage` for the
    zoom level and sidebar width, so a reload test exercises the page's restore path.
  - `npm run e2e:ui` (`e2e/ui/app.spec.ts`):
    - the Ctrl shortcuts zoom in, out and reset, and the level survives a reload;
    - dragging the border resizes the sidebar within its limits, the width survives a
      reload, and a double-click resets it;
    - there is no "LimaDeck" text in the sidebar, and + still opens New VM.
  - `e2e/dev.sh e2e/app/run.sh`: the real app still passes under Xvfb with the bigger window.
    Add a check that Ctrl+= changes the zoom in the real webview, if WebDriver can see it.
  - Re-render the screenshots (`SHOTS=<dir> npx playwright test shots`) the way webview zoom
    draws them: viewport 1024×656 (the default window at 125%) and `deviceScaleFactor: 1.25`.
    Then update `main`, `starting`, `edit-yaml` and
    `terminal` in `docs/screenshots/`.
  - Update the ROADMAP's Design and Window chrome rows: logo row removed, Instances shares the
    traffic-light row, and the default zoom is 125%.
- **Owner checks (Mac)**:
  - the View menu and ⌘=/⌘−/⌘0, including while the terminal and the YAML editor have focus;
  - the Instances row lined up with the traffic lights at 75%, 125% and 175%;
  - the terminal stays sharp and correctly fitted after zooming on Retina;
  - the sidebar drag feels right and never moves the window;
  - an existing install opens at 125%.

## Result

_Filled in by `impl`: what shipped, deviations from this shape, owner checks still to do,
follow-ups (with backlog paths), and one line on what this shape could have said better._
