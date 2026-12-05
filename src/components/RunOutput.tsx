// The body of a run, wherever it is shown: the output panel on an instance's
// page (OutputPanel) and the full-pane view of a create (RunView).
import { useEffect, useRef } from "react";
import { cn } from "cn";
import { failedTitle } from "@/lib/format";
import type { Run } from "@/lib/store";

/** The error box on failure, the output, and the tail of ha.stderr.log on failure. */
export function RunBody({ run, live, logClassName }: { run: Run; live: boolean; logClassName?: string }) {
  const failed = !live && run.ok === false;
  const logRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const el = logRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [run.lines.length]);

  return (
    <>
      {failed && run.error && (
        <section
          aria-label="Error"
          className="flex max-h-[30%] flex-none flex-col gap-2 overflow-auto rounded-[10px] border border-warn-line bg-warn-bg px-4 py-3"
        >
          <h2 className="m-0 text-[13px] font-semibold text-warn-ink">{failedTitle(run.action)}</h2>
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
        className={cn(
          "selectable min-h-[60px] flex-auto overflow-auto rounded-[10px] border border-line bg-surface px-4 py-3 font-mono text-[12px] leading-[1.75] text-ink-2",
          logClassName,
        )}
      >
        {run.command && <div className="whitespace-pre text-ink-4">$ {run.command}</div>}
        {run.lines.length === 0 && live && <div className="text-ink-4">Waiting for output…</div>}
        {run.lines.map((l, i) => (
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
      {failed && run.log.length > 0 && (
        <div className="flex max-h-[34%] flex-none flex-col gap-2">
          <h2 className="m-0 px-1 text-[12px] font-semibold text-ink-4">ha.stderr.log · last lines</h2>
          <div className="selectable min-h-0 overflow-auto rounded-[10px] border border-line bg-surface px-4 py-3 font-mono text-[12px] leading-[1.75] text-ink-2">
            {run.log.map(([level, msg], i) => (
              <div key={i} className={cn("whitespace-pre", (level === "fatal" || level === "error") && "text-bad-ink")}>
                {level ? `${level.toUpperCase().slice(0, 4).padEnd(5)}${msg}` : msg}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
