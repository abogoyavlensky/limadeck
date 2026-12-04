import { AlertTriangle, Copy, X } from "lucide-react";
import { actionNoun, busyLabel, seconds } from "@/lib/format";
import { dismissRun, type Run } from "@/lib/store";
import type { Action } from "@/lib/types";
import { Header, Title } from "./Header";
import { copyRun, useNow } from "@/lib/run";
import { RunBody } from "./RunOutput";
import { Button, Spinner } from "./ui";

/**
 * The full pane for a run with no instance page to show it on: a create in
 * progress, or a create that failed before the instance existed. Every other
 * action shows its output in the instance's OutputPanel.
 */
export function RunView({ name, run, busy }: { name: string; run?: Run; busy?: Action }) {
  const live = Boolean(busy);
  const now = useNow(live);
  const action = busy ?? run?.action ?? "create";
  const startedAt = run?.startedAt ?? now;
  const elapsed = (run?.finishedAt ?? now) - startedAt;
  const failed = !live && run?.ok === false;

  return (
    <>
      <Header>
        <div className="flex items-center gap-3">
          <Title>{name}</Title>
          {live ? (
            <span className="inline-flex items-center gap-[6px] text-[12.5px] text-busy" aria-live="polite">
              <Spinner />
              {busyLabel(action)} {seconds(elapsed)}
            </span>
          ) : failed ? (
            <span className="inline-flex items-center gap-[6px] text-[12.5px] text-bad-ink">
              <AlertTriangle size={14} />
              Failed after {seconds(elapsed)}
            </span>
          ) : null}
        </div>
        {failed && (
          <Button icon={<X size={14} />} onClick={() => dismissRun(name)}>
            Close
          </Button>
        )}
      </Header>
      <div className="flex min-h-0 flex-auto flex-col gap-3 bg-canvas px-6 py-5">
        <div className="flex flex-wrap items-center justify-end gap-3">
          {live && <span className="text-[12.5px] text-ink-3">Actions are paused until the {actionNoun(action)} finishes</span>}
          {run && (
            <Button icon={<Copy size={13} />} onClick={() => copyRun(run)}>
              Copy output
            </Button>
          )}
        </div>
        {run && <RunBody run={run} live={live} logClassName="min-h-[160px]" />}
      </div>
    </>
  );
}
