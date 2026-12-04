// Helpers for showing a run (store.ts Run): its summary line, copying its
// output, and a clock for elapsed times.
import { useEffect, useState } from "react";
import { actionNoun, busyLabel, doneLabel, seconds } from "./format";
import type { Run } from "./store";

/** After this long, a stop that has not finished offers Force stop. */
export const STOP_PATIENCE_MS = 10_000;

/** The current time, updated every `interval` ms while `active`. */
export function useNow(active: boolean, interval = 500) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(t);
  }, [active, interval]);
  return now;
}

export type Tone = "busy" | "ok" | "bad";

/** "Starting… 4 s", "Started in 7 s" or "Start failed after 6 s". */
export function runSummary(run: Run, live: boolean, now: number): { tone: Tone; label: string } {
  const elapsed = seconds((run.finishedAt ?? now) - run.startedAt);
  if (live) return { tone: "busy", label: `${busyLabel(run.action)} ${elapsed}` };
  if (run.ok) return { tone: "ok", label: `${doneLabel(run.action)} in ${elapsed}` };
  const noun = actionNoun(run.action);
  return { tone: "bad", label: `${noun[0].toUpperCase()}${noun.slice(1)} failed after ${elapsed}` };
}

export function copyRun(run: Run) {
  const text = [run.command ? `$ ${run.command}` : "", ...run.lines.map((l) => l.text)].filter(Boolean).join("\n");
  void navigator.clipboard?.writeText(text);
}
