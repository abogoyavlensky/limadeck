import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Copy, FileCode, Play, Square, SquareTerminal } from "lucide-react";
import { cn } from "cn";
import { api } from "@/lib/api";
import { actionNoun, busyLabel, seconds } from "@/lib/format";
import { act, dismissRun, startEditing, type Run } from "@/lib/store";
import type { Action, Instance } from "@/lib/types";
import { Header, Title } from "./Header";
import { Button, Spinner } from "./ui";

/** After this long, a stop that has not finished offers Force stop. */
const STOP_PATIENCE_MS = 10_000;

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

const failedTitle = (action: Action) => {
  switch (action) {
    case "create":
      return "The VM was not created";
    case "start":
      return "The VM did not start";
    case "restart":
    case "saveAndRestart":
      return "The restart did not finish";
    case "stop":
    case "forceStop":
      return "The VM did not stop";
    case "delete":
      return "The VM was not deleted";
    default:
      return "The changes were not saved";
  }
};

export function RunView({ name, inst, run, busy }: { name: string; inst?: Instance; run?: Run; busy?: Action }) {
  const live = Boolean(busy);
  const now = useNow(live);
  const action = busy ?? run?.action ?? "start";
  const startedAt = run?.startedAt ?? now;
  const elapsed = (run?.finishedAt ?? now) - startedAt;
  const failed = !live && run?.ok === false;
  const logRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const el = logRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [run?.lines.length]);

  const copy = () => {
    const text = [run?.command ? `$ ${run.command}` : "", ...(run?.lines.map((l) => l.text) ?? [])].filter(Boolean).join("\n");
    void navigator.clipboard?.writeText(text);
  };

  const stopping = action === "stop" && live && elapsed > STOP_PATIENCE_MS;
  const canForceStop = (failed && (action === "stop" || action === "forceStop")) || stopping;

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
        <div className="flex flex-wrap items-center gap-[6px]">
          {live && (
            <>
              {inst?.status === "Running" && (
                <Button icon={<SquareTerminal size={15} />} disabled>
                  Open shell
                </Button>
              )}
              {canForceStop ? (
                <Button variant="danger" icon={<Square size={12} fill="currentColor" />} onClick={() => act(() => api.stop(name, true))}>
                  Force stop
                </Button>
              ) : (
                <Button icon={<Square size={12} fill="currentColor" />} disabled>
                  Stop
                </Button>
              )}
            </>
          )}
          {failed && (
            <>
              <Button icon={<ArrowLeft size={14} />} onClick={() => dismissRun(name)}>
                {inst ? "Back to details" : "Close"}
              </Button>
              {inst && (action === "start" || action === "restart" || action === "saveAndRestart") && (
                <Button icon={<FileCode size={14} />} onClick={() => { dismissRun(name); startEditing(name, "yaml"); }}>
                  Edit YAML
                </Button>
              )}
              {canForceStop && (
                <Button variant="danger" icon={<Square size={12} fill="currentColor" />} onClick={() => act(() => api.stop(name, true))}>
                  Force stop
                </Button>
              )}
              {inst && (action === "start" || action === "restart") && (
                <Button variant="primary" icon={<Play size={13} fill="currentColor" />} onClick={() => act(() => api.start(name))}>
                  Try again
                </Button>
              )}
            </>
          )}
        </div>
      </Header>
      <div className="flex min-h-0 flex-auto flex-col gap-3 bg-canvas px-6 py-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <code className="selectable truncate font-mono text-[12.5px] font-medium text-ink-2">{run?.command ?? ""}</code>
          <div className="flex items-center gap-3">
            {live && <span className="text-[12.5px] text-ink-3">Actions are paused until the {actionNoun(action)} finishes</span>}
            <Button icon={<Copy size={13} />} onClick={copy}>
              Copy output
            </Button>
          </div>
        </div>
        {failed && run?.error && (
          <section aria-label="Error" className="flex flex-col gap-2 rounded-[10px] border border-warn-line bg-warn-bg px-4 py-3">
            <h2 className="m-0 text-[13px] font-semibold text-warn-ink">{failedTitle(action)}</h2>
            <div className="selectable font-mono text-[12px] leading-[1.6] break-words whitespace-pre-wrap text-warn-ink">{run.error}</div>
          </section>
        )}
        <div
          ref={logRef}
          role="log"
          aria-label="Output"
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
          }}
          className="selectable min-h-[160px] flex-auto overflow-auto rounded-[10px] border border-line bg-surface px-4 py-3 font-mono text-[12px] leading-[1.75] text-ink-2"
        >
          {run?.lines.length === 0 && live && <div className="text-ink-4">Waiting for output…</div>}
          {run?.lines.map((l, i) => (
            <div
              key={i}
              className={cn(
                "whitespace-pre",
                l.level === "step" && "mt-2 font-semibold text-ink",
                (l.level === "error" || l.level === "fatal") && "text-bad-ink",
                l.level === "warning" && "text-warn-ink",
                live && i === run.lines.length - 1 && l.level !== "step" && "text-busy",
              )}
            >
              {l.text}
            </div>
          ))}
        </div>
        {failed && run && run.log.length > 0 && (
          <div className="flex max-h-[38%] min-h-0 flex-col gap-2">
            <h2 className="m-0 px-1 text-[12px] font-semibold text-ink-4">ha.stderr.log · last lines</h2>
            <div className="selectable overflow-auto rounded-[10px] border border-line bg-surface px-4 py-3 font-mono text-[12px] leading-[1.75] text-ink-2">
              {run.log.map(([level, msg], i) => (
                <div key={i} className={cn("whitespace-pre", (level === "fatal" || level === "error") && "text-bad-ink")}>
                  {level ? `${level.toUpperCase().slice(0, 4).padEnd(5)}${msg}` : msg}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
