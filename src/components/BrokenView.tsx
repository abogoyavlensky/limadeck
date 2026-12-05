import { useEffect, useState } from "react";
import { Copy, FileCode, FolderOpen, Play, Square, Trash2 } from "lucide-react";
import { cn } from "cn";
import { api } from "@/lib/api";
import { STOP_PATIENCE_MS, useNow } from "@/lib/run";
import { act, openDialog, startEditing, useApp } from "@/lib/store";
import type { Instance, LogLine } from "@/lib/types";
import { Header, Title } from "./Header";
import { OutputPanel } from "./OutputPanel";
import { Button, StatusDot } from "./ui";

export function BrokenView({ inst }: { inst: Instance }) {
  const [log, setLog] = useState<LogLine[]>([]);
  const errorsKey = inst.errors.join("\n");
  const mac = useApp((s) => s.info?.platform === "macos");
  const busy = useApp((s) => s.snap.busy[inst.name]);
  const live = Boolean(busy);
  const run = useApp((s) => s.runs[inst.name]);
  const now = useNow(busy === "stop");
  // A stop that hangs keeps its way out even if the instance turns Broken meanwhile.
  const hungStop = busy === "stop" && run !== undefined && now - run.startedAt > STOP_PATIENCE_MS;
  // Re-read the log when a run finishes, so "last start attempt" matches the output panel.
  const finishedAt = run?.finishedAt;
  useEffect(() => {
    let live = true;
    api.readLog(inst.name).then((l) => live && setLog(l), () => live && setLog([]));
    return () => {
      live = false;
    };
  }, [inst.name, errorsKey, finishedAt]);

  return (
    <>
      <Header>
        <div className="flex items-center gap-3">
          <Title>{inst.name}</Title>
          <span className="inline-flex items-center gap-[6px] text-[12.5px] text-bad-ink">
            <StatusDot status="Broken" busy={false} />
            Broken
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-[6px]">
          <Button variant="primary" icon={<FileCode size={14} />} disabled={live} onClick={() => startEditing(inst.name, "yaml")}>
            Edit YAML
          </Button>
          <Button icon={<Play size={13} fill="currentColor" />} disabled={live} onClick={() => act(() => api.start(inst.name))}>
            Try start
          </Button>
          {hungStop && (
            <Button variant="danger" icon={<Square size={12} fill="currentColor" />} onClick={() => act(() => api.stop(inst.name, true))}>
              Force stop
            </Button>
          )}
          <Button variant="danger" aria-label="Delete instance" icon={<Trash2 size={15} />} disabled={live} onClick={() => openDialog({ kind: "delete", name: inst.name })} />
        </div>
      </Header>
      <div className="flex min-h-0 flex-auto flex-col">
        <div className="flex min-h-0 flex-auto flex-col gap-[18px] overflow-y-auto bg-canvas px-6 py-[22px]">
          <section aria-label="Error details" className="flex flex-col gap-2 rounded-[10px] border border-warn-line bg-warn-bg px-4 py-[14px]">
            <h2 className="m-0 text-[13.5px] font-semibold text-warn-ink">Lima can't load this instance</h2>
            <p className="m-0 text-ink-2">
              The instance directory exists, but its configuration doesn't load. Fix the YAML to bring it back, or delete the instance.
            </p>
            {inst.errors.map((e) => (
              <div key={e} className="selectable overflow-x-auto rounded-[7px] border border-warn-line bg-surface px-3 py-[10px] font-mono text-[12px] leading-[1.7] whitespace-pre-wrap text-warn-ink">
                {e}
              </div>
            ))}
          </section>
          <div className="flex min-h-[220px] flex-auto flex-col gap-2">
            <div className="flex items-center justify-between px-1">
              <h2 className="m-0 text-[12px] font-semibold text-ink-4">ha.stderr.log · last start attempt</h2>
              <div className="flex gap-[6px]">
                <Button icon={<Copy size={13} />} onClick={() => void navigator.clipboard?.writeText(log.map(([, m]) => m).join("\n"))}>
                  Copy
                </Button>
                <Button icon={<FolderOpen size={14} />} onClick={() => act(() => api.reveal(inst.name))}>
                  {mac ? "Reveal in Finder" : "Open folder"}
                </Button>
              </div>
            </div>
            <section aria-label="Host agent log" className="selectable flex-auto overflow-auto rounded-[10px] border border-line bg-surface px-4 py-[14px] font-mono text-[12px] leading-[1.75] text-ink-2">
              {log.length === 0 && <span className="text-ink-4">No host agent log: the instance has not been started since this happened.</span>}
              {log.map(([level, msg], i) => (
                <div key={i} className={cn("whitespace-pre", (level === "fatal" || level === "error") && "text-bad-ink")}>
                  {msg}
                </div>
              ))}
            </section>
          </div>
        </div>
        <OutputPanel name={inst.name} />
      </div>
    </>
  );
}
