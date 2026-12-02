import { openDialog, useApp } from "@/lib/store";
import { installUpdate } from "@/lib/updates";
import { Button, Modal, Spinner } from "./ui";

export function UpdateDialog() {
  const open = useApp((s) => s.dialog?.kind === "update");
  const u = useApp((s) => s.update);
  const version = useApp((s) => s.info?.version);
  return (
    <Modal open={open} onOpenChange={(o) => !o && openDialog(null)} title="Software update" className="w-[440px]">
      <div className="flex flex-col gap-3 px-5 pt-5 pb-[18px]">
        <h1 className="m-0 text-[15px] font-semibold tracking-[-0.01em]">
          {u.status === "available" || u.status === "downloading" ? `LimaDeck ${u.version} is available` : "Software update"}
        </h1>
        {u.status === "checking" && (
          <p className="m-0 flex items-center gap-2 text-ink-3">
            <Spinner /> Checking for updates…
          </p>
        )}
        {u.status === "none" && <p className="m-0 text-ink-3">LimaDeck {version} is the latest version.</p>}
        {u.status === "error" && <p className="selectable m-0 text-bad-ink">Couldn't check for updates: {u.error}</p>}
        {u.status === "available" && (
          <>
            <p className="m-0 text-ink-3">You have {version}. The update downloads, is verified, and LimaDeck relaunches. Running VMs are not affected.</p>
            {u.notes && <pre className="selectable m-0 max-h-[200px] overflow-auto rounded-[8px] border border-line bg-canvas p-3 font-sans text-[12.5px] whitespace-pre-wrap">{u.notes}</pre>}
          </>
        )}
        {u.status === "downloading" && (
          <div className="flex flex-col gap-2">
            <div className="h-[6px] overflow-hidden rounded-full bg-segment">
              <div className="h-full bg-primary transition-[width]" style={{ width: `${Math.round((u.progress ?? 0) * 100)}%` }} />
            </div>
            <p className="m-0 text-[12px] text-ink-4">Downloading… LimaDeck relaunches when it's installed.</p>
          </div>
        )}
      </div>
      <footer className="flex justify-end gap-2 border-t border-line bg-canvas px-5 py-3">
        <Button onClick={() => openDialog(null)} disabled={u.status === "downloading"}>
          {u.status === "available" ? "Later" : "Close"}
        </Button>
        {u.status === "available" && (
          <Button variant="primary" onClick={() => void installUpdate()}>
            Install and relaunch
          </Button>
        )}
      </footer>
    </Modal>
  );
}
