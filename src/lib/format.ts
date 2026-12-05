import type { Action, Instance, Status } from "./types";

/** What an instance is doing, for its list row and header (mirrors core::commands::Action). */
export function busyLabel(action: Action): string {
  switch (action) {
    case "create":
      return "Creating…";
    case "start":
    case "saveAndStart":
      return "Starting…";
    case "stop":
    case "forceStop":
      return "Stopping…";
    case "restart":
    case "saveAndRestart":
      return "Restarting…";
    case "edit":
    case "saveYaml":
      return "Saving…";
    case "delete":
      return "Deleting…";
  }
}

/** "start", "stop", ... for sentences like "Actions are paused until the start finishes". */
export function actionNoun(action: Action): string {
  switch (action) {
    case "create":
      return "create";
    case "start":
    case "saveAndStart":
      return "start";
    case "stop":
    case "forceStop":
      return "stop";
    case "restart":
    case "saveAndRestart":
      return "restart";
    case "edit":
    case "saveYaml":
      return "save";
    case "delete":
      return "delete";
  }
}

/** "Started", "Stopped", ... for "Started in 7 s". */
export function doneLabel(action: Action): string {
  switch (action) {
    case "create":
      return "Created";
    case "start":
    case "saveAndStart":
      return "Started";
    case "stop":
    case "forceStop":
      return "Stopped";
    case "restart":
    case "saveAndRestart":
      return "Restarted";
    case "edit":
    case "saveYaml":
      return "Saved";
    case "delete":
      return "Deleted";
  }
}

/** The heading of a failed action's error box. */
export function failedTitle(action: Action): string {
  switch (action) {
    case "create":
      return "The VM was not created";
    case "start":
      return "The VM did not start";
    case "restart":
    case "saveAndRestart":
      return "The restart did not finish";
    case "saveAndStart":
      return "The save and start did not finish";
    case "stop":
    case "forceStop":
      return "The VM did not stop";
    case "delete":
      return "The VM was not deleted";
    default:
      return "The changes were not saved";
  }
}

export function statusText(status: Status | undefined, busy: Action | undefined): string {
  if (busy) return busyLabel(busy);
  return status ?? "";
}

/** `/Users/me/code` → `~/code`. */
export function tildify(path: string, home: string | undefined): string {
  if (!home || home === "/") return path;
  if (path === home) return "~";
  if (path.startsWith(home + "/")) return "~" + path.slice(home.length);
  return path;
}

export function seconds(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}

/** How long ago something happened, for "Started in 7 s · 3 min ago". */
export function ago(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return `${Math.floor(s / 3600)} h ago`;
}

export function byName(list: Instance[], name: string | null): Instance | undefined {
  return name ? list.find((i) => i.name === name) : undefined;
}

/** The line/column in a Lima YAML error like `[3:7] sequence end token`, 1-based. */
export function yamlErrorPosition(message: string): { line: number; column: number } | null {
  const m = /\[(\d+):(\d+)\]/.exec(message);
  return m ? { line: Number(m[1]), column: Number(m[2]) } : null;
}
