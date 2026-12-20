// The backend, as typed functions. Inside Tauri these are IPC calls and
// events; in a plain browser (UI tests, `npm run dev`) they go to the fake
// backend in ./fake.ts.
import type {
  ActionFinished,
  ActionStarted,
  AppInfo,
  CreateRequest,
  Fields,
  FormCheck,
  LogLine,
  OutputLine,
  Snapshot,
  TerminalId,
  ZoomDirection,
} from "./types";

type Unlisten = () => void;

export interface Backend {
  invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T>;
  listen<T>(event: string, cb: (payload: T) => void): Promise<Unlisten>;
}

export const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

let backend: Promise<Backend> | null = null;

function getBackend(): Promise<Backend> {
  if (!backend) {
    backend = inTauri
      ? Promise.all([import("@tauri-apps/api/core"), import("@tauri-apps/api/event")]).then(([core, event]) => ({
          invoke: <T>(cmd: string, args?: Record<string, unknown>) => core.invoke<T>(cmd, args),
          listen: <T>(name: string, cb: (p: T) => void) => event.listen<T>(name, (e) => cb(e.payload)),
        }))
      : import("./fake").then((m) => m.fakeBackend());
  }
  return backend;
}

const call = async <T>(cmd: string, args?: Record<string, unknown>) => (await getBackend()).invoke<T>(cmd, args);

/** A YAML file from the native file dialog, or null. A browser has no such
    dialog: there the fake backend picks. */
export async function pickYamlFile(): Promise<string | null> {
  if (!inTauri) return call<string | null>("pick_yaml_file");
  const { open } = await import("@tauri-apps/plugin-dialog");
  const picked = await open({ multiple: false, title: "Choose a Lima YAML file", filters: [{ name: "Lima YAML", extensions: ["yaml", "yml"] }] });
  return typeof picked === "string" ? picked : null;
}

export const api = {
  appInfo: () => call<AppInfo>("app_info"),
  snapshot: () => call<Snapshot>("snapshot"),
  recheckLima: () => call<Snapshot>("recheck_lima"),
  listTemplates: () => call<string[]>("list_templates"),
  fileFields: (path: string) => call<Fields>("file_fields", { path }),
  start: (name: string) => call<void>("start", { name }),
  stop: (name: string, force = false) => call<void>("stop", { name, force }),
  restart: (name: string) => call<void>("restart", { name }),
  delete: (name: string) => call<void>("delete", { name }),
  checkCreateForm: (req: CreateRequest) => call<FormCheck>("check_create_form", { req }),
  suggestName: (base: string) => call<string>("suggest_name", { base }),
  create: (req: CreateRequest) => call<void>("create", { req }),
  editFields: (name: string) => call<Fields>("edit_fields", { name }),
  checkEditForm: (name: string, fields: Fields) => call<FormCheck>("check_edit_form", { name, fields }),
  saveEdit: (name: string, fields: Fields, start: boolean) => call<void>("save_edit", { name, fields, start }),
  readYaml: (name: string) => call<string>("read_yaml", { name }),
  validateYaml: (text: string) => call<string | null>("validate_yaml", { text }),
  saveYaml: (name: string, text: string, start: boolean) => call<void>("save_yaml", { name, text, start }),
  openShell: (name: string) => call<void>("open_shell", { name }),
  shellStart: (name: string, cols: number, rows: number) => call<number>("shell_start", { name, cols, rows }),
  shellWrite: (name: string, data: string) => call<void>("shell_write", { name, data }),
  shellResize: (name: string, cols: number, rows: number) => call<void>("shell_resize", { name, cols, rows }),
  shellEnd: (name: string) => call<void>("shell_end", { name }),
  openUrl: (url: string) => call<void>("open_url", { url }),
  readLog: (name: string) => call<LogLine[]>("read_log", { name }),
  reveal: (name: string) => call<void>("reveal", { name }),
  setTerminal: (terminal: TerminalId) => call<void>("set_terminal", { terminal }),
  setOpenAtLogin: (enabled: boolean) => call<boolean>("set_open_at_login", { enabled }),
  takePendingSelect: () => call<string | null>("take_pending_select"),
  zoom: (direction: ZoomDirection) => call<number>("zoom", { direction }),
  setSidebarWidth: (width: number) => call<number>("set_sidebar_width", { width }),
};

export interface Events {
  snapshot: Snapshot;
  "action-started": ActionStarted;
  "action-output": OutputLine;
  "action-finished": ActionFinished;
  "select-instance": string;
  "open-terminal": string;
  "shell-output": { name: string; id: number; data: number[] };
  "shell-exit": { name: string; id: number; code: number | null; reason: string };
  menu: "settings" | "new-vm" | "check-updates";
  /** The new zoom level, from the View menu or a shortcut. */
  zoom: number;
}

export async function on<K extends keyof Events>(event: K, cb: (payload: Events[K]) => void): Promise<Unlisten> {
  return (await getBackend()).listen<Events[K]>(event, cb);
}

/// The text of an error from `invoke` (Rust returns `Err(String)`).
export function errorText(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return String(e);
}
