import { useEffect, useRef, useState } from "react";
import { ArrowLeft, RotateCw, SquareTerminal, X } from "lucide-react";
import { attach, endSession, hideTerminal, reconnect } from "@/lib/shells";
import { useApp } from "@/lib/store";
import type { Instance } from "@/lib/types";
import { Header, Title } from "./Header";
import { Button, Spinner } from "./ui";

/** The instance's built-in terminal session, in place of its details. */
export function TerminalView({ inst }: { inst: Instance }) {
  const name = inst.name;
  const session = useApp((s) => s.sessions[name]);
  const box = useRef<HTMLDivElement>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const state = session?.state ?? "connecting";

  useEffect(() => {
    let detach: (() => void) | undefined;
    let gone = false;
    if (box.current)
      attach(name, box.current).then(
        (d) => (gone ? d() : (detach = d)),
        (e) => setLoadError(`The terminal could not load: ${String(e)}`),
      );
    return () => {
      gone = true;
      detach?.();
    };
    // A reconnect starts a new session in the same terminal.
  }, [name, session?.id, state]);

  return (
    <>
      <Header>
        <div className="flex items-center gap-3">
          <SquareTerminal size={16} className="text-ink-icon" />
          <Title>{name}</Title>
          <span className="text-[12.5px] text-ink-3">
            {state === "connecting" ? "Connecting…" : state === "live" ? "limactl shell" : "Session ended"}
          </span>
        </div>
        <div className="flex items-center gap-[6px]">
          <Button icon={<ArrowLeft size={14} />} onClick={() => hideTerminal(name)}>
            Details
          </Button>
          {state === "live" && (
            <Button icon={<X size={14} />} onClick={() => endSession(name)}>
              End session
            </Button>
          )}
        </div>
      </Header>
      <div className="flex min-h-0 flex-auto flex-col gap-3 bg-canvas p-4">
        {(state === "ended" || loadError) && (
          <section
            aria-label="Session ended"
            className="flex flex-none flex-wrap items-center justify-between gap-3 rounded-[10px] border border-line bg-surface px-4 py-3"
          >
            <div className="flex flex-col gap-[2px]">
              <h2 className="m-0 text-[13px] font-semibold">Session ended</h2>
              <p className="selectable m-0 text-[12.5px] text-ink-3">{loadError ?? session?.reason}</p>
            </div>
            <div className="flex items-center gap-[6px]">
              {inst.status === "Running" && !loadError && (
                <Button variant="primary" icon={<RotateCw size={14} />} onClick={() => reconnect(name)}>
                  Reconnect
                </Button>
              )}
              <Button onClick={() => hideTerminal(name)}>Back to details</Button>
            </div>
          </section>
        )}
        <div className="relative min-h-0 flex-auto overflow-hidden rounded-[10px] border border-line bg-surface p-2">
          <div ref={box} role="application" aria-label={`Terminal for ${name}`} className="h-full w-full" />
          {state === "connecting" && !loadError && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-ink-4">
              <Spinner /> Connecting to {name}…
            </div>
          )}
        </div>
      </div>
    </>
  );
}
