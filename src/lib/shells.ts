// The built-in terminal: one session per running instance. The backend runs
// `limactl shell <name>` in a PTY and streams its bytes; ghostty-web (Ghostty's
// engine as WASM) draws them. Terminals live here, outside React, so a session
// keeps its scrollback while the user is on another instance or screen.
import type { FitAddon, Terminal } from "ghostty-web";
import { api, errorText, on } from "./api";
import { useApp, type Session } from "./store";

interface Entry {
  term: Terminal;
  fit: FitAddon;
  /** The element the terminal draws into; moved into whichever view shows it. */
  host: HTMLDivElement;
  /** The latest attach; an older one's cleanup must not take the terminal away. */
  owner: number;
}
let attaches = 0;

const terms = new Map<string, Entry>();
let engine: Promise<typeof import("ghostty-web")> | null = null;

/** ghostty-web and its WASM load the first time a session opens, not at launch. */
function loadEngine() {
  if (!engine) {
    engine = import("ghostty-web").then(async (m) => {
      await m.init();
      return m;
    });
    engine.catch(() => (engine = null));
  }
  return engine;
}

// Design C, light: the canvas colours and ANSI colours readable on white.
const theme = {
  background: "#ffffff",
  foreground: "#18181b",
  cursor: "#18181b",
  cursorAccent: "#ffffff",
  selectionBackground: "#c9d8ea",
  selectionForeground: "#18181b",
  black: "#18181b",
  red: "#b42318",
  green: "#2e6f1e",
  yellow: "#8a5a00",
  blue: "#1d4e89",
  magenta: "#8e3a8e",
  cyan: "#0f6e74",
  white: "#8a8a93",
  brightBlack: "#5b5b63",
  brightRed: "#c2410c",
  brightGreen: "#3e9b2f",
  brightYellow: "#a16207",
  brightBlue: "#2563b0",
  brightMagenta: "#a347a3",
  brightCyan: "#13878e",
  brightWhite: "#d4d4d8",
};

// Read lazily: store.ts imports this module, so useApp isn't ready at load time.
type AppState = ReturnType<typeof useApp.getState>;
const set = (patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => useApp.setState(patch);
const get = () => useApp.getState();

function setSession(name: string, session: Session | null) {
  set((s) => {
    const sessions = { ...s.sessions };
    if (session) sessions[name] = session;
    else delete sessions[name];
    return { sessions };
  });
}

/** Open shell with LimaDeck chosen: show the instance's terminal, starting a session if it has none. */
export function openTerminal(name: string) {
  set((s) => ({ selected: name, editing: null, shellShown: { ...s.shellShown, [name]: true } }));
  const session = get().sessions[name];
  if (session?.state === "ended") reconnect(name);
  else if (!session) setSession(name, { id: null, state: "connecting", reason: null });
}

/** Back to details. An ended session is let go; a live one keeps running. */
export function hideTerminal(name: string) {
  set((s) => ({ shellShown: { ...s.shellShown, [name]: false } }));
  if (get().sessions[name]?.state === "ended") dispose(name);
}

export function endSession(name: string) {
  void api.shellEnd(name);
}

// What a program in the last session may have left switched on: mouse
// reporting, application cursor keys, bracketed paste, a hidden cursor,
// colours. The scrollback stays.
const RESET_MODES = "\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1006l\x1b[?1l\x1b[?2004l\x1b[?25h\x1b[0m\r\n";
// Leaving the alternate screen also restores the saved cursor, so it is sent
// only when a full-screen program left it on: on the normal screen it would
// move the cursor up and the new session would overwrite the old output.
const LEAVE_ALT_SCREEN = "\x1b[?1049l";

/** A new session in the same terminal, below the old output. */
export function reconnect(name: string) {
  const term = terms.get(name)?.term;
  if (term) term.write((term.buffer.active.type === "alternate" ? LEAVE_ALT_SCREEN : "") + RESET_MODES);
  setSession(name, { id: null, state: "connecting", reason: null });
}

function dispose(name: string) {
  const entry = terms.get(name);
  if (entry) {
    entry.term.dispose();
    entry.host.remove();
    terms.delete(name);
  }
  setSession(name, null);
}

/** Instances that are gone take their sessions with them. */
export function forgetSessionsOfMissing(names: string[]) {
  for (const name of Object.keys(get().sessions)) if (!names.includes(name)) dispose(name);
}

/**
 * Puts the instance's terminal into `container`, creating it on first use,
 * and starts the session if it is waiting to connect. Returns a cleanup that
 * takes the terminal out again (it keeps running).
 */
export async function attach(name: string, container: HTMLElement): Promise<() => void> {
  const m = await loadEngine();
  let entry = terms.get(name);
  if (!entry) {
    const term = new m.Terminal({
      fontSize: 13,
      fontFamily: '"JetBrains Mono Variable", ui-monospace, "SF Mono", Menlo, monospace',
      cursorBlink: true,
      scrollback: 10000,
      theme,
    });
    const fit = new m.FitAddon();
    term.loadAddon(fit);
    const host = document.createElement("div");
    host.className = "h-full w-full";
    container.appendChild(host);
    term.open(host);
    fit.fit();
    fit.observeResize();
    term.onData((data) => {
      if (get().sessions[name]?.state === "live") void api.shellWrite(name, data);
    });
    term.onResize(({ cols, rows }) => {
      if (get().sessions[name]?.state === "live") void api.shellResize(name, cols, rows);
    });
    entry = { term, fit, host, owner: 0 };
    terms.set(name, entry);
  } else {
    container.appendChild(entry.host);
    entry.fit.fit();
  }
  const token = ++attaches;
  entry.owner = token;
  entry.term.focus();
  void connectIfWaiting(name);
  const mine = entry;
  return () => {
    if (mine.owner === token) mine.host.remove();
  };
}

async function connectIfWaiting(name: string) {
  const session = get().sessions[name];
  const entry = terms.get(name);
  if (!entry || session?.state !== "connecting" || session.id !== null || starting.has(name)) return;
  starting.add(name);
  try {
    const id = await api.shellStart(name, entry.term.cols, entry.term.rows);
    const now = get().sessions[name];
    // The session may already have ended (its exit can beat this reply).
    if (now?.state === "connecting") setSession(name, { id, state: "live", reason: null });
    else if (now && now.id === null) setSession(name, { ...now, id });
  } catch (e) {
    setSession(name, { id: null, state: "ended", reason: errorText(e) });
  } finally {
    starting.delete(name);
  }
}
const starting = new Set<string>();

/** The terminal's visible text, for tests (a canvas has none of its own). */
export function terminalText(name: string): string {
  const term = terms.get(name)?.term;
  if (!term) return "";
  const buf = term.buffer.active;
  const lines: string[] = [];
  for (let y = 0; y < buf.length; y++) lines.push(buf.getLine(y)?.translateToString(true) ?? "");
  return lines.join("\n").trimEnd();
}

/** Output and exits from the backend, matched to the session they belong to. */
export async function wireShells() {
  await on("shell-output", ({ name, id, data }) => {
    const session = get().sessions[name];
    if (!session || session.state === "ended") return;
    if (session.id !== null && session.id !== id) return;
    terms.get(name)?.term.write(new Uint8Array(data));
  });
  await on("shell-exit", ({ name, id, reason }) => {
    const session = get().sessions[name];
    if (!session || session.state === "ended") return;
    if (session.id !== null && session.id !== id) return;
    setSession(name, { id, state: "ended", reason });
  });
  // Cmd+click on a link: ghostty-web calls window.open, which a webview
  // ignores; send web links to the browser instead.
  const open = window.open.bind(window);
  window.open = (url?: string | URL, ...rest) => {
    const href = url?.toString() ?? "";
    if (/^https?:\/\//i.test(href)) {
      void api.openUrl(href);
      return null;
    }
    return open(url, ...rest);
  };
  (window as unknown as Record<string, unknown>).__terminalText = terminalText;
  watchPixelRatio();
}

/**
 * Zooming (or moving to another display) changes the device pixel ratio.
 * ghostty-web reads it once, when the terminal is made, so tell each terminal
 * the new one: its next frame redraws its canvas sharp at the new ratio.
 */
function watchPixelRatio() {
  const query = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
  query.addEventListener(
    "change",
    () => {
      for (const { term, fit } of terms.values()) {
        const renderer = (term as unknown as { renderer?: { devicePixelRatio: number } }).renderer;
        if (renderer) renderer.devicePixelRatio = window.devicePixelRatio;
        fit.fit();
      }
      watchPixelRatio();
    },
    { once: true },
  );
}
