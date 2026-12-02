// In-app updates from GitHub Releases (tauri-plugin-updater): checked at
// launch and every six hours, installed on request, then a relaunch. The
// plugin verifies each download against the public key in tauri.conf.json.
import { errorText } from "./api";
import { openDialog, useApp, type UpdateState } from "./store";

const SIX_HOURS = 6 * 60 * 60 * 1000;
let timer: ReturnType<typeof setInterval> | undefined;
type Update = Awaited<ReturnType<typeof import("@tauri-apps/plugin-updater").check>>;
let pending: Update = null;

const setUpdate = (u: UpdateState) => useApp.setState({ update: u });

export function startUpdateChecks() {
  void checkForUpdates(false);
  clearInterval(timer);
  timer = setInterval(() => void checkForUpdates(false), SIX_HOURS);
}

export async function checkForUpdates(manual: boolean) {
  const { info, update } = useApp.getState();
  if (update.status === "downloading") return;
  if (!info?.updatesEnabled) {
    if (manual) {
      setUpdate({ status: "error", error: "Updates are off in this build.", manual });
      openDialog({ kind: "update" });
    }
    return;
  }
  setUpdate({ status: "checking", manual });
  if (manual) openDialog({ kind: "update" });
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    pending = await check();
    if (pending) setUpdate({ status: "available", version: pending.version, notes: pending.body ?? "", manual });
    else setUpdate({ status: "none", manual });
  } catch (e) {
    setUpdate({ status: "error", error: errorText(e), manual });
  }
}

export async function installUpdate() {
  if (!pending) return;
  const version = pending.version;
  let total = 0;
  let got = 0;
  setUpdate({ status: "downloading", version, progress: 0 });
  try {
    await pending.downloadAndInstall((event) => {
      if (event.event === "Started") total = event.data.contentLength ?? 0;
      if (event.event === "Progress") {
        got += event.data.chunkLength;
        setUpdate({ status: "downloading", version, progress: total ? got / total : 0 });
      }
    });
    const { relaunch } = await import("@tauri-apps/plugin-process");
    await relaunch();
  } catch (e) {
    setUpdate({ status: "error", version, error: errorText(e), manual: true });
  }
}
