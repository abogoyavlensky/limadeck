import { useState } from "react";
import { Copy, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { applySnapshot, useApp } from "@/lib/store";
import { Logo } from "./Logo";
import { Button, Spinner } from "./ui";

/** Full-window guidance when `limactl` is missing, too old or broken. */
export function LimaGuide() {
  const lima = useApp((s) => s.snap.lima);
  const [checking, setChecking] = useState(false);
  const recheck = async () => {
    setChecking(true);
    try {
      applySnapshot(await api.recheckLima());
    } finally {
      setChecking(false);
    }
  };
  const command = lima.state === "missing" ? "brew install lima" : lima.state === "tooOld" ? "brew upgrade lima" : null;
  const title =
    lima.state === "missing"
      ? "LimaDeck needs Lima"
      : lima.state === "tooOld"
        ? `Lima ${lima.version} is too old`
        : "limactl doesn't work";
  const body =
    lima.state === "missing"
      ? "LimaDeck manages Lima virtual machines, and Lima isn't installed. Install it with Homebrew, then check again."
      : lima.state === "tooOld"
        ? `LimaDeck needs Lima ${lima.minVersion} or newer. Upgrade it, then check again.`
        : `LimaDeck found limactl at ${lima.path ?? "?"}, but it didn't report its version.`;

  return (
    <div data-tauri-drag-region className="flex h-full items-center justify-center bg-canvas p-6">
      <div className="flex w-[440px] max-w-full flex-col items-center gap-4 text-center">
        <Logo size={56} />
        <h1 className="m-0 text-[18px] font-semibold tracking-[-0.01em]">{title}</h1>
        <p className="m-0 text-ink-3">{body}</p>
        {lima.detail && <pre className="selectable m-0 max-w-full overflow-auto rounded-[8px] border border-warn-line bg-warn-bg p-3 text-left font-mono text-[12px] whitespace-pre-wrap text-warn-ink">{lima.detail}</pre>}
        {command && (
          <div className="flex w-full items-center justify-between gap-2 rounded-[10px] border border-line bg-surface py-2 pr-2 pl-4">
            <code className="selectable font-mono text-[13px]">{command}</code>
            <Button aria-label="Copy command" icon={<Copy size={14} />} onClick={() => void navigator.clipboard?.writeText(command)} />
          </div>
        )}
        <Button variant="primary" icon={checking ? <Spinner className="border-white/40 border-t-white" /> : <RefreshCw size={14} />} disabled={checking} onClick={recheck}>
          Check again
        </Button>
        <p className="m-0 text-[12px] text-ink-4">
          Lima's install guide: <span className="selectable font-mono">lima-vm.io/docs/installation</span>
        </p>
      </div>
    </div>
  );
}
