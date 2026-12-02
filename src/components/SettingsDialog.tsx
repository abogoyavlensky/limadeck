import { cn } from "cn";
import { api } from "@/lib/api";
import { act, openDialog, useApp } from "@/lib/store";
import type { TerminalId } from "@/lib/types";
import { checkForUpdates } from "@/lib/updates";
import { Button, Checkbox, Modal } from "./ui";

export function SettingsDialog() {
  const open = useApp((s) => s.dialog?.kind === "settings");
  const info = useApp((s) => s.info);
  if (!info) return null;
  const setInfo = (patch: Partial<typeof info>) => useApp.setState({ info: { ...info, ...patch } });

  const chooseTerminal = async (t: TerminalId) => {
    if (await act(() => api.setTerminal(t))) setInfo({ terminal: t });
  };
  const toggleLogin = (on: boolean) =>
    act(async () => {
      const now = await api.setOpenAtLogin(on);
      setInfo({ openAtLogin: now });
    });

  return (
    <Modal open={open} onOpenChange={(o) => !o && openDialog(null)} title="Settings" className="w-[440px]">
      <div className="flex flex-col gap-5 px-5 pt-5 pb-[18px]">
        <h1 className="m-0 text-[15px] font-semibold tracking-[-0.01em]">Settings</h1>
        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-[12px] font-semibold text-ink-4">Open shell in</h2>
          {info.terminals.length === 0 ? (
            <p className="m-0 text-ink-3">Open shell uses your system's default terminal here.</p>
          ) : (
            <div role="radiogroup" aria-label="Terminal" className="flex gap-[2px] self-start rounded-[8px] bg-segment p-[2px]">
              {info.terminals.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={info.terminal === t.id}
                  onClick={() => chooseTerminal(t.id)}
                  className={cn(
                    "h-[26px] rounded-[6px] px-[14px] text-[12.5px]",
                    info.terminal === t.id ? "bg-surface font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.12)]" : "font-medium text-ink-3",
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-[12px] font-semibold text-ink-4">Startup</h2>
          <Checkbox checked={info.openAtLogin} onChange={(on) => void toggleLogin(on)}>
            <span className="text-[13px] text-ink">Open LimaDeck at login</span>
          </Checkbox>
          <p className="m-0 text-[12px] text-ink-4">LimaDeck starts in the menu bar. Closing the window keeps it there; VMs keep running when you quit.</p>
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-[12px] font-semibold text-ink-4">Updates</h2>
          <div className="flex items-center justify-between gap-3">
            <span className="text-ink-3">LimaDeck {info.version}</span>
            <Button disabled={!info.updatesEnabled} onClick={() => void checkForUpdates(true)}>
              Check for updates
            </Button>
          </div>
          {!info.updatesEnabled && <p className="m-0 text-[12px] text-ink-4">Updates are checked only in release builds on macOS.</p>}
        </section>
      </div>
      <footer className="flex justify-end border-t border-line bg-canvas px-5 py-3">
        <Button onClick={() => openDialog(null)}>Done</Button>
      </footer>
    </Modal>
  );
}
