import { useEffect } from "react";
import { Plus, X } from "lucide-react";
import { BrokenView } from "./components/BrokenView";
import { CreateDialog } from "./components/CreateDialog";
import { DeleteDialog } from "./components/DeleteDialog";
import { Detail } from "./components/Detail";
import { EditView } from "./components/EditView";
import { LimaGuide } from "./components/LimaGuide";
import { Logo } from "./components/Logo";
import { RunView } from "./components/RunView";
import { SettingsDialog } from "./components/SettingsDialog";
import { TerminalView } from "./components/TerminalView";
import { Sidebar } from "./components/Sidebar";
import { Button, Spinner } from "./components/ui";
import { UpdateDialog } from "./components/UpdateDialog";
import { init, openDialog, useApp } from "./lib/store";

function Pane() {
  const { snap, selected, runs, editing, sessions, shellShown } = useApp();
  if (!selected) return <Empty />;
  const inst = snap.instances.find((i) => i.name === selected);
  const busy = snap.busy[selected];
  const run = runs[selected];
  // A create has no instance page until it is done (its start step included);
  // every other action shows its output in the page's OutputPanel.
  if (busy === "create") return <RunView key={selected} name={selected} run={run} busy={busy} />;
  if (!inst) {
    if (run && run.ok === false && !run.dismissed) return <RunView key={selected} name={selected} run={run} />;
    return <Empty />;
  }
  if (editing?.name === selected) return <EditView key={selected} inst={inst} mode={editing.mode} />;
  if (shellShown[selected] && sessions[selected]) return <TerminalView key={selected} inst={inst} />;
  if (inst.status === "Broken") return <BrokenView key={selected} inst={inst} />;
  return <Detail key={selected} inst={inst} />;
}

function Empty() {
  const count = useApp((s) => s.snap.instances.length);
  return (
    <div data-tauri-drag-region className="flex flex-auto items-center justify-center bg-canvas p-6">
      {count === 0 ? (
        <div className="flex max-w-[380px] flex-col items-center gap-3 text-center">
          <Logo size={44} />
          <h1 className="m-0 text-[16px] font-semibold">No VMs yet</h1>
          <p className="m-0 text-ink-3">Create one from a Lima template. LimaDeck also shows VMs you create with limactl in a terminal.</p>
          <Button variant="primary" icon={<Plus size={15} />} onClick={() => openDialog({ kind: "create" })}>
            New VM
          </Button>
        </div>
      ) : (
        <p className="text-ink-4">Select an instance.</p>
      )}
    </div>
  );
}

function Notice() {
  const notice = useApp((s) => s.notice);
  const listError = useApp((s) => s.snap.listError);
  const text = notice ?? (listError ? `limactl list failed: ${listError}` : null);
  if (!text) return null;
  return (
    <div role="alert" className="flex flex-none items-start justify-between gap-3 border-b border-warn-line bg-warn-bg px-5 py-2 text-[12.5px] text-warn-ink">
      <span className="selectable">{text}</span>
      {notice && (
        <button type="button" aria-label="Dismiss" onClick={() => useApp.setState({ notice: null })} className="text-warn-ink">
          <X size={14} />
        </button>
      )}
    </div>
  );
}

export default function App() {
  const ready = useApp((s) => s.ready);
  const lima = useApp((s) => s.snap.lima.state);
  const zoom = useApp((s) => s.info?.zoom ?? 1);
  useEffect(() => {
    void init();
  }, []);
  // The webview is zoomed natively; CSS reads the level as --zoom to keep
  // things that sit beside native chrome (the traffic lights) in place.
  useEffect(() => {
    document.documentElement.style.setProperty("--zoom", String(zoom));
  }, [zoom]);

  if (!ready || lima === "checking")
    return (
      <div data-tauri-drag-region className="flex h-full items-center justify-center gap-2 bg-canvas text-ink-4">
        <Spinner /> Looking for Lima…
      </div>
    );
  if (lima !== "ok") return <LimaGuide />;
  return (
    <div className="flex h-full">
      <Sidebar />
      <main className="flex min-w-0 flex-auto flex-col">
        <Notice />
        <Pane />
      </main>
      <CreateDialog />
      <DeleteDialog />
      <SettingsDialog />
      <UpdateDialog />
    </div>
  );
}
