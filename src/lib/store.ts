import { create } from "zustand";
import { api, errorText, inTauri, on } from "./api";
import type { Action, AppInfo, LogLine, Origin, Snapshot } from "./types";
import { checkForUpdates, startUpdateChecks } from "./updates";
import { forgetSessionsOfMissing, openTerminal, wireShells } from "./shells";
import { zoomKey } from "./zoom";

export interface Run {
  action: Action;
  command: string;
  lines: { level: string; text: string }[];
  startedAt: number;
  finishedAt: number | null;
  ok: boolean | null;
  error: string | null;
  log: LogLine[];
  /** Where it was started: the window, or the menu bar. */
  origin: Origin;
  /** The output panel is folded to its one-line strip. */
  collapsed: boolean;
  /** A finished failure of an instance that doesn't exist (a failed create) the user has closed. */
  dismissed: boolean;
}

/** A built-in terminal session (see shells.ts). */
export interface Session {
  /** The backend's session id, once known. */
  id: number | null;
  state: "connecting" | "live" | "ended";
  /** Why it ended, in words. */
  reason: string | null;
}

export type Dialog = { kind: "create" } | { kind: "delete"; name: string } | { kind: "settings" } | { kind: "update" };

export interface UpdateState {
  status: "idle" | "checking" | "none" | "available" | "downloading" | "error";
  version?: string;
  notes?: string;
  progress?: number;
  error?: string;
  /** Show the result even when there is nothing new (a manual check). */
  manual?: boolean;
}

interface State {
  ready: boolean;
  info: AppInfo | null;
  snap: Snapshot;
  selected: string | null;
  editing: { name: string; mode: "form" | "yaml" } | null;
  runs: Record<string, Run>;
  sessions: Record<string, Session>;
  /** Instances whose terminal is the view shown when they are selected. */
  shellShown: Record<string, boolean>;
  dialog: Dialog | null;
  notice: string | null;
  update: UpdateState;
  /** The output panel's height in px, shared by every instance. */
  outputHeight: number;
}

const empty: Snapshot = {
  lima: { state: "checking", path: null, version: null, minVersion: "2.0.0", limaHome: "", detail: null },
  instances: [],
  busy: {},
  listError: null,
};

export const useApp = create<State>(() => ({
  ready: false,
  info: null,
  snap: empty,
  selected: null,
  editing: null,
  runs: {},
  sessions: {},
  shellShown: {},
  dialog: null,
  notice: null,
  update: { status: "idle" },
  outputHeight: 240,
}));

/** A failed run opens the output panel at least this tall, so the error, output and log fit. */
const FAILED_OUTPUT_HEIGHT = 330;

const set = useApp.setState;
const get = useApp.getState;

/** Whether `name` still has something to show: an instance, a running action, or an unclosed failure. */
function present(s: State, name: string): boolean {
  if (s.snap.instances.some((i) => i.name === name)) return true;
  if (s.snap.busy[name]) return true;
  const run = s.runs[name];
  return Boolean(run && run.ok === false && !run.dismissed);
}

function fixSelection() {
  const s = get();
  if (s.selected && present(s, s.selected)) return;
  set({ selected: s.snap.instances[0]?.name ?? null });
}

export function select(name: string | null) {
  set((s) => ({ selected: name, editing: s.editing?.name === name ? s.editing : null }));
  fixSelection();
}

export function applySnapshot(snap: Snapshot) {
  set({ snap });
  fixSelection();
  forgetSessionsOfMissing(snap.instances.map((i) => i.name));
  const editing = get().editing;
  if (editing && !snap.instances.some((i) => i.name === editing.name)) set({ editing: null });
}

let noticeTimer: ReturnType<typeof setTimeout> | undefined;
export function notify(message: string) {
  clearTimeout(noticeTimer);
  set({ notice: message });
  noticeTimer = setTimeout(() => set({ notice: null }), 7000);
}

/** Runs a command that starts a job; its errors (e.g. "busy") become a notice. */
export async function act(fn: () => Promise<unknown>): Promise<boolean> {
  try {
    await fn();
    return true;
  } catch (e) {
    notify(errorText(e));
    return false;
  }
}

export function dismissRun(name: string) {
  set((s) => (s.runs[name] ? { runs: { ...s.runs, [name]: { ...s.runs[name], dismissed: true } } } : {}));
  fixSelection();
}

/** Folds the instance's output panel to its strip, or opens it. */
export function setOutputCollapsed(name: string, collapsed: boolean) {
  set((s) => (s.runs[name] ? { runs: { ...s.runs, [name]: { ...s.runs[name], collapsed } } } : {}));
}

/** The output panel's height; the caller clamps it to the space it has. */
export function setOutputHeight(px: number) {
  set({ outputHeight: Math.round(px) });
}

export function openDialog(dialog: Dialog | null) {
  set({ dialog });
}

export function startEditing(name: string, mode: "form" | "yaml") {
  set({ editing: { name, mode }, selected: name });
}

export function stopEditing() {
  set({ editing: null });
}

let started = false;

/**
 * The zoom shortcuts, caught before the terminal or the YAML editor can take
 * them. The backend applies the level and announces it with a `zoom` event.
 */
function onZoomKey(e: KeyboardEvent) {
  const z = zoomKey(e, get().info?.platform === "macos", inTauri);
  if (!z) return;
  e.stopPropagation();
  // The View menu's accelerator acts on it once the page lets it through.
  if (z.menu) return;
  e.preventDefault();
  api.zoom(z.direction).catch((err) => set({ notice: `The zoom level wasn't saved: ${errorText(err)}` }));
}

/** Saves a dragged or reset sidebar width; the width on screen stays either way. */
export function saveSidebarWidth(px: number) {
  api
    .setSidebarWidth(px)
    .then((sidebarWidth) => set((s) => (s.info ? { info: { ...s.info, sidebarWidth } } : {})))
    .catch((err) => set({ notice: `The sidebar width wasn't saved: ${errorText(err)}` }));
}

export async function init() {
  if (started) return;
  started = true;
  window.addEventListener("keydown", onZoomKey, true);
  await on("zoom", (zoom) => set((s) => (s.info ? { info: { ...s.info, zoom } } : {})));
  await on("snapshot", applySnapshot);
  await on("action-started", (e) => {
    set((s) => ({
      // An action started from the window shows its output on the instance's page,
      // so a save from the editor lands there at once.
      editing: e.origin === "window" && s.editing?.name === e.name ? null : s.editing,
      runs: {
        ...s.runs,
        [e.name]: {
          action: e.action,
          command: e.command,
          lines: [],
          startedAt: Date.now(),
          finishedAt: null,
          ok: null,
          error: null,
          log: [],
          origin: e.origin,
          // A click opens the output; the menu bar keeps whatever the user chose before.
          collapsed: e.origin === "window" ? false : (s.runs[e.name]?.collapsed ?? true),
          dismissed: false,
        },
      },
    }));
  });
  await on("action-output", (e) => {
    set((s) => {
      const run = s.runs[e.name];
      if (!run) return {};
      return { runs: { ...s.runs, [e.name]: { ...run, lines: [...run.lines, { level: e.level, text: e.text }] } } };
    });
  });
  await on("action-finished", (e) => {
    set((s) => {
      const run = s.runs[e.name];
      if (!run) return {};
      const done: Run = { ...run, finishedAt: Date.now(), ok: e.ok, error: e.error, log: e.log };
      if (e.ok) return { runs: { ...s.runs, [e.name]: done } };
      // Failures are explained, not swallowed: the panel opens, tall enough to read.
      return {
        runs: { ...s.runs, [e.name]: { ...done, collapsed: false } },
        outputHeight: Math.max(s.outputHeight, FAILED_OUTPUT_HEIGHT),
      };
    });
    fixSelection();
  });
  await on("select-instance", (name) => select(name));
  await on("open-terminal", (name) => openTerminal(name));
  await wireShells();
  await on("menu", (id) => {
    if (id === "settings") openDialog({ kind: "settings" });
    if (id === "new-vm") openDialog({ kind: "create" });
    if (id === "check-updates") void checkForUpdates(true);
  });
  const [info, snap] = await Promise.all([api.appInfo(), api.snapshot()]);
  set({ info, ready: true });
  applySnapshot(snap);
  const pending = await api.takePendingSelect();
  if (pending) select(pending);
  if (info.updatesEnabled) startUpdateChecks();
}
