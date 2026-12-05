// The last action's output, docked at the bottom of an instance's page. It
// streams while the action runs and stays when it ends, so the page never
// switches away under the user. Folded, it is a one-line strip.
import { useRef, type PointerEvent } from "react";
import { AlertTriangle, Check, ChevronDown, ChevronRight, Copy } from "lucide-react";
import { cn } from "cn";
import { actionNoun, ago } from "@/lib/format";
import { copyRun, runSummary, useNow, type Tone } from "@/lib/run";
import { setOutputCollapsed, setOutputHeight, useApp } from "@/lib/store";
import { RunBody } from "./RunOutput";
import { Button, Spinner } from "./ui";

const MIN_HEIGHT = 120;
/** Room always left for the detail cards above the panel. */
const KEEP_ABOVE = 160;

/** Toggles the panel and keeps keyboard focus on the toggle that replaces the clicked one. */
function toggle(name: string, collapsed: boolean) {
  setOutputCollapsed(name, collapsed);
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-output-toggle="${CSS.escape(name)}"]`)?.focus());
}

const toneText: Record<Tone, string> = { busy: "text-busy", ok: "text-ink-2", bad: "text-bad-ink" };

function ToneIcon({ tone }: { tone: Tone }) {
  if (tone === "busy") return <Spinner />;
  if (tone === "ok") return <Check size={14} strokeWidth={2.6} className="flex-none text-ok" />;
  return <AlertTriangle size={14} className="flex-none text-bad" />;
}

export function OutputPanel({ name }: { name: string }) {
  const run = useApp((s) => s.runs[name]);
  const busy = useApp((s) => s.snap.busy[name]);
  const height = useApp((s) => s.outputHeight);
  const live = Boolean(busy) && run?.finishedAt == null;
  // Fast while the elapsed time ticks; slow afterwards, for "3 min ago".
  const now = useNow(Boolean(run), live ? 500 : 15_000);
  const panel = useRef<HTMLElement>(null);
  if (!run) return null;

  const { tone, label } = runSummary(run, live, now);
  const noun = actionNoun(run.action);
  const paused = `Actions are paused until the ${noun} finishes`;
  const meta = [live ? paused : run.finishedAt != null ? ago(now - run.finishedAt) : "", run.origin === "menu" ? "from the menu bar" : ""]
    .filter(Boolean)
    .join(" · ");

  if (run.collapsed)
    return (
      <button
        type="button"
        aria-label="Show output"
        aria-expanded={false}
        data-output-toggle={name}
        onClick={() => toggle(name, false)}
        className="flex h-[34px] w-full min-w-0 flex-none items-center gap-2 border-t border-line bg-canvas pr-4 pl-3 text-left text-[12.5px] text-ink-3 hover:bg-sidebar"
      >
        <ChevronRight size={14} className="flex-none" />
        <ToneIcon tone={tone} />
        <span className={cn("whitespace-nowrap font-medium", toneText[tone])}>
          {live ? label : `Last ${noun} · ${label}`}
        </span>
        <span className="min-w-0 flex-auto truncate text-ink-4">{meta}</span>
        <span className="whitespace-nowrap font-medium text-busy">Show output</span>
      </button>
    );

  const startDrag = (e: PointerEvent<HTMLDivElement>) => {
    const el = panel.current;
    const column = el?.parentElement?.clientHeight;
    if (!el || !column) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const y0 = e.clientY;
    const h0 = el.offsetHeight;
    const max = Math.max(MIN_HEIGHT, column - KEEP_ABOVE);
    let h = h0;
    const move = (ev: globalThis.PointerEvent) => {
      h = Math.min(max, Math.max(MIN_HEIGHT, h0 - (ev.clientY - y0)));
      el.style.height = `${h}px`;
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      setOutputHeight(h);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  };

  return (
    <section
      ref={panel}
      aria-label="Output panel"
      style={{ height }}
      className="relative flex max-h-[calc(100%-160px)] min-h-[120px] flex-none flex-col border-t border-line bg-canvas"
    >
      <div
        aria-hidden
        onPointerDown={startDrag}
        className="absolute inset-x-0 -top-1 z-10 h-2 cursor-ns-resize hover:bg-[linear-gradient(transparent_3px,var(--color-busy-soft)_3px_5px,transparent_5px)]"
      />
      <div className="flex min-w-0 flex-none items-center gap-2 py-[7px] pr-4 pl-2">
        <button
          type="button"
          aria-label="Hide output"
          aria-expanded
          data-output-toggle={name}
          onClick={() => toggle(name, true)}
          className="inline-flex h-[22px] w-[22px] flex-none items-center justify-center rounded-[5px] text-ink-3 hover:bg-selected"
        >
          <ChevronDown size={14} />
        </button>
        <ToneIcon tone={tone} />
        <span className={cn("whitespace-nowrap text-[12.5px] font-semibold", toneText[tone])}>
          {label}
        </span>
        <span className="min-w-0 flex-auto truncate text-[12px] text-ink-4">{meta}</span>
        <Button icon={<Copy size={13} />} onClick={() => copyRun(run)}>
          Copy output
        </Button>
      </div>
      {/* When the panel is too short for every section, the body scrolls as a whole. */}
      <div className="flex min-h-0 flex-auto flex-col gap-2 overflow-y-auto px-4 pb-3">
        <RunBody run={run} live={live} />
      </div>
    </section>
  );
}
