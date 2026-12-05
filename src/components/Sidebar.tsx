import { Plus, SquareTerminal } from "lucide-react";
import { cn } from "cn";
import { statusText } from "@/lib/format";
import { openDialog, select, useApp } from "@/lib/store";
import { StatusDot } from "./ui";

export function Sidebar() {
  const { snap, selected, info, update, sessions } = useApp();
  const mac = info?.platform === "macos";
  // Instances being created are not in Lima's list yet; show them too.
  const creating = Object.entries(snap.busy)
    .filter(([name, a]) => a === "create" && !snap.instances.some((i) => i.name === name))
    .map(([name]) => name);
  const rows = [
    ...snap.instances.map((i) => ({ name: i.name, status: i.status as string | undefined })),
    ...creating.map((name) => ({ name, status: undefined })),
  ].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <aside className="flex min-w-0 flex-auto flex-col gap-1 bg-sidebar px-[10px] pt-[14px] pb-[10px]">
      {/* On macOS the traffic lights sit at the left of this row (overlay
          title bar). They are native and don't zoom, so the row keeps their
          height and clears them in physical points: CSS px divided by --zoom. */}
      <div
        data-tauri-drag-region
        className={cn("flex flex-none items-center justify-between gap-2", mac ? "-mx-[10px] -mt-[14px] pr-[10px]" : "pl-2")}
        style={mac ? { height: "calc(38px / var(--zoom, 1))", paddingLeft: "calc(80px / var(--zoom, 1))" } : undefined}
      >
        {/* The label gives way first, so + stays visible in a 180px sidebar at 75%. */}
        <span data-tauri-drag-region className="min-w-0 truncate text-[11.5px] font-semibold text-ink-4">
          Instances
        </span>
        <button
          type="button"
          aria-label="New VM"
          title="New VM"
          onClick={() => openDialog({ kind: "create" })}
          // Never taller than the traffic lights' row, even at 175%.
          className="inline-flex size-[min(26px,calc(38px/var(--zoom,1)))] flex-none items-center justify-center rounded-[6px] text-ink-icon hover:bg-selected"
        >
          <Plus size={16} strokeWidth={2} />
        </button>
      </div>
      <nav aria-label="Instances" className="flex min-h-0 flex-col gap-px overflow-y-auto">
        {rows.map(({ name, status }) => {
          const busy = snap.busy[name];
          const current = selected === name;
          return (
            <button
              key={name}
              type="button"
              aria-current={current ? "page" : undefined}
              onClick={() => select(name)}
              className={cn(
                "flex h-[34px] flex-none items-center gap-[9px] rounded-[7px] px-2 text-left text-ink",
                current ? "bg-selected" : "hover:bg-selected/60",
              )}
            >
              <StatusDot status={status} busy={Boolean(busy)} />
              <span className={cn("min-w-0 flex-auto truncate", current ? "font-semibold" : "font-medium")}>{name}</span>
              {sessions[name]?.state === "live" && (
                <SquareTerminal size={13} aria-label="Shell session open" className="flex-none text-ink-4" />
              )}
              <span
                className={cn(
                  "flex-none text-[12px]",
                  busy ? "text-busy" : status === "Broken" ? "text-bad-ink" : current ? "text-ink-3" : "text-ink-4",
                )}
              >
                {statusText(status as never, busy)}
              </span>
            </button>
          );
        })}
      </nav>
      <div className="mt-auto flex items-center justify-between gap-2 px-2 py-[6px]">
        <span className="font-mono text-[11.5px] text-ink-4">{snap.lima.version ? `limactl ${snap.lima.version}` : ""}</span>
        {update.status === "available" && (
          <button
            type="button"
            onClick={() => openDialog({ kind: "update" })}
            className="rounded-full bg-primary px-2 py-[2px] text-[11.5px] font-semibold text-white"
          >
            Update
          </button>
        )}
      </div>
    </aside>
  );
}
