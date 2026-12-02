import { useState } from "react";
import { AlertTriangle, Lock } from "lucide-react";
import { api } from "@/lib/api";
import { tildify } from "@/lib/format";
import { act, openDialog, useApp } from "@/lib/store";
import { Button, Modal, TextInput } from "./ui";

export function DeleteDialog() {
  const dialog = useApp((s) => s.dialog);
  const name = dialog?.kind === "delete" ? dialog.name : null;
  return (
    <Modal open={Boolean(name)} onOpenChange={(o) => !o && openDialog(null)} title={`Delete ${name}?`} className="w-[460px]">
      {name && <DeleteForm key={name} name={name} />}
    </Modal>
  );
}

function DeleteForm({ name }: { name: string }) {
  const inst = useApp((s) => s.snap.instances.find((i) => i.name === name));
  const home = useApp((s) => s.info?.home);
  const [typed, setTyped] = useState("");
  if (!inst) return null;
  const running = inst.status === "Running";
  const mono = "font-mono text-[12px]";

  if (inst.protected) {
    return (
      <>
        <div className="flex flex-col gap-[14px] px-5 pt-5 pb-[18px]">
          <h1 className="m-0 flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em]">
            <Lock size={16} /> {name} is protected
          </h1>
          <p className="m-0 text-ink-2">
            Lima prevents deleting protected instances. To delete it, first run{" "}
            <code className={`selectable ${mono}`}>limactl unprotect {name}</code> in a terminal.
          </p>
        </div>
        <footer className="flex justify-end gap-2 border-t border-line bg-canvas px-5 py-3">
          <Button onClick={() => openDialog(null)}>Close</Button>
        </footer>
      </>
    );
  }

  const del = async () => {
    if (typed !== name) return;
    if (await act(() => api.delete(name))) openDialog(null);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void del();
      }}
    >
      <div className="flex flex-col gap-[14px] px-5 pt-5 pb-[18px]">
        <h1 className="m-0 text-[15px] font-semibold tracking-[-0.01em]">Delete {name}?</h1>
        <p className="m-0 text-ink-2">
          This removes the VM and its disk at <span className={mono}>{tildify(inst.dir, home)}</span>. Files in mounted host folders are not
          touched. This can't be undone.
        </p>
        {running && (
          <div className="flex items-center gap-[9px] rounded-[8px] border border-warn-line bg-warn-bg px-[10px] py-2 text-[12.5px] text-warn-ink">
            <AlertTriangle size={18} className="flex-none" />
            <span>
              {name} is running. It will be stopped with <span className={mono}>--force</span>.
            </span>
          </div>
        )}
        <label className="flex flex-col gap-[6px] text-[12.5px] text-ink-3">
          Type the instance name to confirm
          <TextInput autoFocus placeholder={name} value={typed} onChange={(e) => setTyped(e.target.value)} className="font-mono text-[12.5px]" />
        </label>
      </div>
      <footer className="flex justify-end gap-2 border-t border-line bg-canvas px-5 py-3">
        <Button onClick={() => openDialog(null)}>Cancel</Button>
        <button
          type="submit"
          disabled={typed !== name}
          className="inline-flex h-[30px] items-center rounded-[7px] border border-[#9A3412] bg-[#B23A0E] px-3 text-[12.5px] font-semibold text-white disabled:opacity-45"
        >
          Delete instance
        </button>
      </footer>
    </form>
  );
}
