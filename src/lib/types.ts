// Mirrors of the Rust types the backend sends (src-tauri/src, core/src).

export type Status = "Running" | "Stopped" | "Broken" | "Unknown";

export type Action =
  | "create"
  | "start"
  | "stop"
  | "forceStop"
  | "restart"
  | "edit"
  | "saveAndRestart"
  | "saveAndStart"
  | "saveYaml"
  | "delete";

export interface Mount {
  location: string;
  mountPoint: string | null;
  writable: boolean;
}

export interface PortForward {
  guest: string;
  host: string;
}

export interface Instance {
  name: string;
  status: Status;
  dir: string;
  vmType: string;
  arch: string;
  cpus: number;
  memory: number;
  disk: number;
  memoryLabel: string;
  diskLabel: string;
  ssh: string;
  image: string;
  mounts: Mount[];
  portForwards: PortForward[];
  protected: boolean;
  limaVersion: string;
  errors: string[];
}

export type LimaState = "checking" | "ok" | "missing" | "tooOld" | "unusable";

export interface LimaInfo {
  state: LimaState;
  path: string | null;
  version: string | null;
  minVersion: string;
  limaHome: string;
  detail: string | null;
}

export interface Snapshot {
  lima: LimaInfo;
  instances: Instance[];
  busy: Record<string, Action>;
  listError: string | null;
}

export type TerminalId = "limadeck" | "terminal" | "iterm" | "ghostty" | "system";

export interface AppInfo {
  version: string;
  home: string;
  platform: string;
  updatesEnabled: boolean;
  terminals: { id: TerminalId; label: string }[];
  terminal: TerminalId;
  openAtLogin: boolean;
  /** The window's zoom level (1.25 is 125%). */
  zoom: number;
  /** The sidebar's width in CSS px, before zoom. */
  sidebarWidth: number;
}

export interface MountField {
  location: string;
  writable: boolean;
}

export interface Fields {
  cpus: number;
  memoryGib: number;
  diskGib: number;
  mounts: MountField[];
}

export interface FieldError {
  field: string;
  message: string;
}

export interface FormCheck {
  errors: FieldError[];
  command: string | null;
}

export interface CreateRequest {
  name: string;
  template: string;
  /** What the YAML file asks for (`fileFields`); null for a template. */
  fileFields: Fields | null;
  fields: Fields;
  startAfter: boolean;
}

export type Origin = "window" | "menu";

export interface ActionStarted {
  name: string;
  action: Action;
  command: string;
  origin: Origin;
}

export interface OutputLine {
  name: string;
  level: string;
  text: string;
}

export interface ActionFinished {
  name: string;
  action: Action;
  ok: boolean;
  error: string | null;
  log: [string, string][];
  origin: Origin;
}

export type LogLine = [level: string, message: string];

export type ZoomDirection = "in" | "out" | "reset";
