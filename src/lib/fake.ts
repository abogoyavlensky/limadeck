// A fake backend for running the UI in a plain browser: `npm run dev` and
// the Playwright UI tests (e2e/ui). It mimics the Rust side's commands and
// events closely enough to exercise every screen, including states real
// Lima rarely produces on demand. URL parameters pick a scenario:
//   ?lima=missing | tooOld        Lima not usable
//   ?instances=none               no instances
//   ?platform=linux               app_info reports Linux (no traffic lights, Ctrl shortcuts)
// Tests drive it further through `window.__fake`.
import type { Backend } from "./api";
import type { Action, CreateRequest, Fields, FieldError, Instance, LogLine, Origin, Snapshot, Status, TerminalId } from "./types";

const GIB = 1024 ** 3;
const home = "/Users/me";

function inst(name: string, status: Status, extra: Partial<Instance> = {}): Instance {
  return {
    name,
    status,
    dir: `${home}/.lima/${name}`,
    vmType: "vz",
    arch: "aarch64",
    cpus: 4,
    memory: 4 * GIB,
    disk: 100 * GIB,
    memoryLabel: "4 GiB",
    diskLabel: "100 GiB",
    ssh: status === "Running" ? "127.0.0.1:60022" : "",
    image: "ubuntu-24.04-server-cloudimg-arm64.img",
    mounts: [{ location: home, mountPoint: home, writable: false }],
    portForwards: [],
    protected: false,
    limaVersion: "2.3.0",
    errors: [],
    ...extra,
  };
}

function demo(): Instance[] {
  return [
    inst("default", "Running", {
      mounts: [
        { location: home, mountPoint: home, writable: false },
        { location: `${home}/code/limadeck`, mountPoint: `${home}/code/limadeck`, writable: true },
        { location: "/tmp/lima", mountPoint: "/tmp/lima", writable: true },
      ],
      portForwards: [
        { guest: "guest :8080", host: "127.0.0.1:8080" },
        { guest: "guest :5432", host: "127.0.0.1:5432" },
      ],
    }),
    // Lima's docker template forwards the rootless Docker socket.
    inst("docker", "Running", {
      protected: true,
      portForwards: [{ guest: "guest /run/user/501/docker.sock", host: `${home}/.lima/docker/sock/docker.sock` }],
    }),
    inst("fedora", "Broken", {
      vmType: "",
      arch: "",
      cpus: 0,
      memory: 0,
      disk: 0,
      memoryLabel: "0",
      diskLabel: "0",
      image: "",
      mounts: [],
      errors: ['field `mounts[1].location` must be an absolute path, got "code/api"'],
    }),
    inst("flaky", "Stopped"),
    inst("ubuntu-lts", "Stopped"),
  ];
}

type Listener = (payload: unknown) => void;

const yamlOf = (i: Instance) =>
  `# Lima config for ${i.name}\nvmType: ${i.vmType || "vz"}\ncpus: ${i.cpus}\nmemory: "${i.memory / GIB}GiB"\ndisk: "${i.disk / GIB}GiB"\nmounts:\n${i.mounts.map((m) => `- location: "${m.location}"\n  writable: ${m.writable}`).join("\n")}\n`;

const gibLabel = (g: number) => `${Number.isInteger(g) ? g : g.toFixed(1)} GiB`;

function checkFields(f: Fields, minDisk: number | null): FieldError[] {
  const errors: FieldError[] = [];
  if (f.cpus < 1) errors.push({ field: "cpus", message: "At least 1 CPU." });
  if (f.memoryGib < 0.5) errors.push({ field: "memoryGib", message: "At least 0.5 GiB." });
  if (f.diskGib < 1) errors.push({ field: "diskGib", message: "At least 1 GiB." });
  if (minDisk !== null && f.diskGib < minDisk)
    errors.push({ field: "diskGib", message: `Lima can grow a disk but not shrink it: at least ${minDisk} GiB.` });
  f.mounts.forEach((m, i) => {
    const loc = m.location.trim();
    if (!loc) errors.push({ field: `mounts.${i}`, message: "Enter a folder." });
    else if (!(loc.startsWith("/") || loc === "~" || loc.startsWith("~/")))
      errors.push({ field: `mounts.${i}`, message: "Use an absolute path or one starting with ~." });
    else if (f.mounts.slice(0, i).some((o) => o.location.trim() === loc)) errors.push({ field: `mounts.${i}`, message: "This folder is already mounted." });
  });
  return errors;
}

/** The `--set` expression for what differs, as core::edit::expression builds it. */
function changes(before: Fields, after: Fields): string | null {
  const parts: string[] = [];
  if (after.cpus !== before.cpus) parts.push(`.cpus = ${after.cpus}`);
  if (after.memoryGib !== before.memoryGib) parts.push(`.memory = "${after.memoryGib}GiB"`);
  if (after.diskGib !== before.diskGib) parts.push(`.disk = "${after.diskGib}GiB"`);
  if (JSON.stringify(after.mounts) !== JSON.stringify(before.mounts)) parts.push(`.mounts = ${JSON.stringify(after.mounts)}`);
  return parts.length ? parts.join(" | ") : null;
}

const fieldsOf = (i: Instance): Fields => ({
  cpus: i.cpus,
  memoryGib: i.memory / GIB,
  diskGib: i.disk / GIB,
  mounts: i.mounts.map((m) => ({ location: m.location, writable: m.writable })),
});

/** As create_args in commands.rs: a template gets every field, a file only the changes. */
function createCommand(r: CreateRequest): string {
  const f = r.fields;
  const set = r.fileFields
    ? changes(r.fileFields, f)
    : `.cpus = ${f.cpus} | .memory = "${f.memoryGib}GiB" | .disk = "${f.diskGib}GiB" | .mounts = ${JSON.stringify(f.mounts)}`;
  return `limactl create --tty=false --name ${r.name.trim()} ${set ? `--set '${set}' ` : ""}${r.template}`;
}

/** YAML files to create from: what Lima resolves them to, or its error. */
const yamlFiles: Record<string, Fields | string> = {
  [`${home}/code/app/dev.yaml`]: {
    cpus: 2,
    memoryGib: 8,
    diskGib: 40,
    mounts: [
      { location: `${home}/code/app`, writable: true },
      { location: home, writable: false },
    ],
  },
  // Lima accepts less memory than the form lets a user enter.
  [`${home}/tiny.yaml`]: { cpus: 1, memoryGib: 0.3, diskGib: 3, mounts: [] },
  [`${home}/broken.yaml`]: `failed to unmarshal YAML (${home}/broken.yaml): [3:1] sequence end token ']' not found`,
};

export function fakeBackend(): Backend {
  const params = new URLSearchParams(window.location.search);
  const listeners = new Map<string, Set<Listener>>();
  const step = Number(params.get("step") ?? 120);
  let instances: Instance[] = params.get("instances") === "none" ? [] : demo();
  const busy: Record<string, Action> = {};
  const yaml: Record<string, string> = {};
  let terminal: TerminalId = "limadeck";
  let openAtLogin = false;
  // Zoom and the sidebar's width are kept across reloads, as the real backend
  // keeps them in settings.json. Zoom is only recorded here: the page is not
  // scaled, so tests check the level, not pixels.
  const ZOOM_STEPS = [0.75, 0.9, 1.0, 1.1, 1.25, 1.5, 1.75];
  const saved = (key: string, fallback: number) => {
    const v = Number(sessionStorage.getItem(`fake.${key}`));
    return v > 0 ? v : fallback;
  };
  let zoom = saved("zoom", 1.25);
  // What the file dialog returns, and the file reads a test is holding back.
  let picked: string | null = Object.keys(yamlFiles)[0];
  let holdReads = false;
  const heldReads: Record<string, () => void> = {};
  let sidebarWidth = saved("sidebarWidth", 232);
  const limaState = (params.get("lima") as Snapshot["lima"]["state"]) ?? "ok";
  let lima: Snapshot["lima"] = {
    state: limaState,
    path: limaState === "missing" ? null : "/opt/homebrew/bin/limactl",
    version: limaState === "missing" ? null : limaState === "tooOld" ? "1.2.1" : "2.3.0",
    minVersion: "2.0.0",
    limaHome: `${home}/.lima`,
    detail: null,
  };
  const calls: { cmd: string; args?: Record<string, unknown> }[] = [];

  const emit = (event: string, payload: unknown) => listeners.get(event)?.forEach((cb) => cb(payload));
  const snap = (): Snapshot => ({
    lima,
    instances: lima.state === "ok" ? structuredClone(instances) : [],
    busy: { ...busy },
    listError: null,
  });
  const publish = () => emit("snapshot", snap());

  // The built-in terminal: a tiny echo shell per running instance, standing
  // in for `limactl shell` in a PTY. Output is bytes, as from the backend.
  const shells: Record<string, { id: number; line: string; cols: number; rows: number }> = {};
  let shellIds = 0;
  const encoder = new TextEncoder();
  const shellOut = (name: string, text: string) => {
    const sh = shells[name];
    if (sh) emit("shell-output", { name, id: sh.id, data: Array.from(encoder.encode(text)) });
  };
  const shellExit = (name: string, code: number | null, reason: string) => {
    const sh = shells[name];
    if (!sh) return;
    delete shells[name];
    emit("shell-exit", { name, id: sh.id, code, reason });
  };
  const prompt = (name: string) => `\x1b[32mme@lima-${name}\x1b[0m:~$ `;
  const runLine = (name: string, line: string) => {
    const cmd = line.trim();
    if (cmd === "exit") return shellExit(name, 0, "The shell exited.");
    if (cmd === "uname" || cmd === "uname -s") shellOut(name, "Linux\r\n");
    else if (cmd === "uname -a") shellOut(name, `Linux lima-${name} 6.8.0 aarch64 GNU/Linux\r\n`);
    else if (cmd === "seq") shellOut(name, Array.from({ length: 200 }, (_, i) => `line ${i + 1}`).join("\r\n") + "\r\n");
    else if (cmd) shellOut(name, `sh: ${cmd.split(" ")[0]}: not found\r\n`);
    shellOut(name, prompt(name));
  };
  const find = (name: string) => {
    const i = instances.find((x) => x.name === name);
    if (!i) throw `There is no instance named ${name}.`;
    return i;
  };
  const setStatus = (name: string, status: Status) => {
    instances = instances.map((i) =>
      i.name === name ? { ...i, status, ssh: status === "Running" ? "127.0.0.1:60022" : "" } : i,
    );
    if (status !== "Running") shellExit(name, 255, `${name} stopped.`);
  };
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  // While held, jobs stop before their last step, so tests can look at a run in progress.
  let held = false;
  // Where the next job comes from; menuAction() sets it to "menu" for one call.
  let origin: Origin = "window";
  let release: (() => void) | null = null;
  const holdPoint = () => (held ? new Promise<void>((r) => (release = r)) : Promise.resolve());

  async function job(
    name: string,
    action: Action,
    command: string,
    lines: string[],
    outcome: () => string | null,
    log: LogLine[] = [],
  ) {
    const from = origin;
    if (busy[name]) throw `${name} is busy. Wait for it to finish.`;
    busy[name] = action;
    emit("action-started", { name, action, command, origin: from });
    publish();
    void (async () => {
      let t = 0;
      for (const text of lines) {
        await sleep(step);
        t += 1;
        emit("action-output", { name, level: text.startsWith("$") ? "step" : "info", text: text.replace("%t", String(t).padStart(4, "0")) });
      }
      await holdPoint();
      await sleep(step);
      const error = outcome();
      if (error) emit("action-output", { name, level: "error", text: error });
      // As in actions.rs: limactl's generic host agent exit is replaced by the
      // host agent's own last fatal or error line.
      const cause = [...log].reverse().find(([level]) => level === "fatal" || level === "error")?.[1];
      const shown = error && cause && /^exiting|ha\.stderr\.log/.test(error) ? cause : error;
      delete busy[name];
      emit("action-finished", { name, action, ok: !error, error: shown, log: error ? log : [], origin: from });
      publish();
    })();
  }

  const startLines = (name: string) => [
    `INFO[%t] Using the existing instance "${name}"`,
    `INFO[%t] Starting the instance "${name}" with VM driver "vz"`,
    `INFO[%t] [hostagent] hostagent socket created at ${home}/.lima/${name}/ha.sock`,
    `INFO[%t] [hostagent] Waiting for the essential requirement 1 of 2: "ssh"`,
    `INFO[%t] READY. Run \`limactl shell ${name}\` to open the shell.`,
  ];

  const commands: Record<string, (a: Record<string, unknown>) => unknown> = {
    app_info: () => ({
      version: "0.1.0",
      home,
      platform: params.get("platform") ?? "macos",
      updatesEnabled: params.get("updates") === "on",
      terminals: [
        { id: "limadeck", label: "LimaDeck" },
        { id: "terminal", label: "Terminal" },
        { id: "iterm", label: "iTerm" },
        { id: "ghostty", label: "Ghostty" },
      ],
      terminal,
      openAtLogin,
      zoom,
      sidebarWidth,
    }),
    snapshot: () => snap(),
    recheck_lima: () => {
      if ((window as unknown as { __fakeLimaFixed?: boolean }).__fakeLimaFixed) {
        lima = { ...lima, state: "ok", path: "/opt/homebrew/bin/limactl", version: "2.3.0" };
      }
      publish();
      return snap();
    },
    list_templates: () => ["alpine", "debian", "default", "docker", "fedora", "ubuntu", "ubuntu-lts", "k3s", "podman"],
    // Stands in for the native file dialog; not a backend command.
    pick_yaml_file: () => picked,
    file_fields: async ({ path }) => {
      const p = path as string;
      if (holdReads) await new Promise<void>((r) => (heldReads[p] = r));
      const f = yamlFiles[p] ?? `open ${p}: no such file or directory`;
      if (typeof f === "string") throw f;
      return structuredClone(f);
    },
    start: ({ name }) => {
      const n = name as string;
      find(n);
      if (n === "flaky")
        return job(n, "start", `limactl start ${n} --tty=false --progress`, startLines(n).slice(0, 3), () => "exiting, status={Running:false Degraded:false Exiting:true} (hint: see ha.stderr.log)", [
          ["info", "hostagent socket created"],
          ["fatal", "could not find firmware for `aarch64`"],
        ]);
      return job(n, "start", `limactl start ${n} --tty=false --progress`, startLines(n), () => {
        setStatus(n, "Running");
        return null;
      });
    },
    stop: ({ name, force }) => {
      const n = name as string;
      find(n);
      if (force) delete busy[n];
      return job(n, force ? "forceStop" : "stop", `limactl stop ${n} --tty=false${force ? " --force" : ""}`, [`INFO[%t] Sending SIGINT to hostagent process`, `INFO[%t] Waiting for the instance to shut down`], () => {
        setStatus(n, "Stopped");
        return null;
      });
    },
    restart: ({ name }) => {
      const n = name as string;
      return job(n, "restart", `limactl restart ${n} --tty=false`, [`INFO[%t] Stopping "${n}"`, ...startLines(n)], () => {
        setStatus(n, "Running");
        return null;
      });
    },
    delete: ({ name }) => {
      const n = name as string;
      const i = find(n);
      if (i.protected) throw `${n} is protected. Run \`limactl unprotect ${n}\` to allow deleting it.`;
      return job(n, "delete", `limactl delete ${n} --tty=false${i.status === "Running" ? " --force" : ""}`, [`INFO[%t] The instance "${n}" was deleted`], () => {
        instances = instances.filter((x) => x.name !== n);
        shellExit(n, 255, `${n} stopped.`);
        return null;
      });
    },
    suggest_name: ({ base }) => {
      let candidate = base as string;
      for (let n = 2; instances.some((i) => i.name === candidate); n++) candidate = `${base}-${n}`;
      return candidate;
    },
    check_create_form: ({ req }) => {
      const r = req as CreateRequest;
      let errors = checkFields(r.fields, null);
      const file = r.fileFields;
      if (file) {
        const same = (f: string) => {
          const key = f.startsWith("mounts") ? "mounts" : (f as keyof Fields);
          return JSON.stringify(file[key]) === JSON.stringify(r.fields[key]);
        };
        errors = errors.filter((e) => !same(e.field));
      } else if (!r.template.startsWith("template:")) errors.unshift({ field: "template", message: "The YAML file has not been read yet." });
      const name = r.name.trim();
      if (!name) errors.unshift({ field: "name", message: "Enter a name." });
      else if (!/^[A-Za-z0-9]+([._-][A-Za-z0-9]+)*$/.test(name))
        errors.unshift({ field: "name", message: "Use letters, digits, and single '-', '_' or '.' between them." });
      else if (instances.some((i) => i.name === name))
        errors.unshift({ field: "name", message: `An instance named ${name} already exists.` });
      return { errors, command: createCommand(r) };
    },
    create: ({ req }) => {
      const r = req as CreateRequest;
      const name = r.name.trim();
      const lines = [`INFO[%t] Attempting to download the image`, `INFO[%t] Downloaded the image`, `INFO[%t] Run \`limactl start ${name}\` to start the instance.`];
      if (r.startAfter) lines.push(`$ limactl start ${name} --tty=false --progress`, ...startLines(name));
      return job(name, "create", createCommand(r), lines, () => {
        instances = [
          ...instances,
          inst(name, r.startAfter ? "Running" : "Stopped", {
            cpus: r.fields.cpus,
            memory: r.fields.memoryGib * GIB,
            disk: r.fields.diskGib * GIB,
            memoryLabel: gibLabel(r.fields.memoryGib),
            diskLabel: gibLabel(r.fields.diskGib),
            mounts: r.fields.mounts.map((m) => ({ location: m.location, mountPoint: null, writable: m.writable })),
          }),
        ].sort((a, b) => a.name.localeCompare(b.name));
        return null;
      });
    },
    edit_fields: ({ name }) => fieldsOf(find(name as string)),
    check_edit_form: ({ name, fields }) => {
      const i = find(name as string);
      const f = fields as Fields;
      const set = changes(fieldsOf(i), f);
      return {
        errors: checkFields(f, i.disk / GIB),
        command: set ? `limactl edit ${name} --tty=false --set '${set}'` : null,
      };
    },
    save_edit: ({ name, fields, start }) => {
      const n = name as string;
      const i = find(n);
      const f = fields as Fields;
      const apply = () => {
        instances = instances.map((x) =>
          x.name === n
            ? {
                ...x,
                cpus: f.cpus,
                memory: f.memoryGib * GIB,
                disk: f.diskGib * GIB,
                memoryLabel: gibLabel(f.memoryGib),
                diskLabel: gibLabel(f.diskGib),
                mounts: f.mounts.map((m) => ({ location: m.location, mountPoint: null, writable: m.writable })),
              }
            : x,
        );
        return null;
      };
      if (i.status === "Running")
        return job(n, "saveAndRestart", `limactl stop ${n} --tty=false`, [`INFO[%t] Stopping`, `$ limactl edit ${n} --tty=false --set …`, `INFO[%t] Instance "${n}" configuration edited`, `$ limactl start ${n} --tty=false --progress`, ...startLines(n)], apply);
      // As in commands.rs: a stopped VM starts after the edit when asked.
      if (start && i.status === "Stopped")
        return job(n, "saveAndStart", `limactl edit ${n} --tty=false --set …`, [`INFO[%t] Instance "${n}" configuration edited`, `$ limactl start ${n} --tty=false --progress`, ...startLines(n)], () => apply() ?? (setStatus(n, "Running"), null));
      return job(n, "edit", `limactl edit ${n} --tty=false --set …`, [`INFO[%t] Instance "${n}" configuration edited`], apply);
    },
    read_yaml: ({ name }) => yaml[name as string] ?? yamlOf(find(name as string)),
    validate_yaml: ({ text }) => {
      const t = text as string;
      const bad = t.split("\n").findIndex((l) => /:\s*\[\s*$/.test(l) || l.includes("invalid"));
      return bad >= 0 ? `failed to unmarshal YAML (lima.yaml): [${bad + 1}:1] sequence end token ']' not found` : null;
    },
    save_yaml: ({ name, text, start }) => {
      const n = name as string;
      const i = find(n);
      const err = commands.validate_yaml({ text }) as string | null;
      const finish = () => {
        if (err) return err;
        yaml[n] = text as string;
        if (i.status === "Broken") instances = instances.map((x) => (x.name === n ? inst(n, "Stopped") : x));
        return null;
      };
      if (start && i.status === "Stopped")
        return job(n, "saveAndStart", `write ${i.dir}/lima.yaml`, [`$ limactl start ${n} --tty=false --progress`, ...startLines(n)], () => finish() ?? (setStatus(n, "Running"), null));
      return job(n, i.status === "Running" ? "saveAndRestart" : "saveYaml", `write ${i.dir}/lima.yaml`, [], finish);
    },
    open_shell: ({ name }) => {
      if (terminal === "limadeck") {
        emit("select-instance", name);
        emit("open-terminal", name);
      }
      return null;
    },
    shell_start: ({ name, cols, rows }) => {
      const n = name as string;
      if (shells[n]) return shells[n].id;
      if (find(n).status !== "Running") throw `${n} is not running. Start it to open a shell.`;
      shells[n] = { id: ++shellIds, line: "", cols: cols as number, rows: rows as number };
      const id = shells[n].id;
      setTimeout(() => shellOut(n, `Welcome to the fake shell on ${n}.\r\n` + prompt(n)), step);
      return id;
    },
    shell_write: ({ name, data }) => {
      const n = name as string;
      const sh = shells[n];
      if (!sh) throw "The session has ended.";
      for (const ch of data as string) {
        if (ch === "\r") {
          shellOut(n, "\r\n");
          const line = sh.line;
          sh.line = "";
          runLine(n, line);
        } else if (ch === "\x7f") {
          if (sh.line) {
            sh.line = sh.line.slice(0, -1);
            shellOut(n, "\b \b");
          }
        } else if (ch >= " ") {
          sh.line += ch;
          shellOut(n, ch);
        }
      }
      return null;
    },
    shell_resize: ({ name, cols, rows }) => {
      const sh = shells[name as string];
      if (sh) Object.assign(sh, { cols, rows });
      return null;
    },
    open_url: () => null,
    shell_end: ({ name }) => {
      shellExit(name as string, null, "You ended the session.");
      return null;
    },
    read_log: () => [
      ["info", `hostagent socket created at ${home}/.lima/fedora/ha.sock`],
      ["info", 'Starting VZ (hint: to watch the boot progress, see "serial*.log")'],
      ["fatal", 'field `mounts[1].location` must be an absolute path, got "code/api"'],
    ],
    reveal: () => null,
    set_terminal: ({ terminal: t }) => {
      terminal = t as TerminalId;
      return null;
    },
    set_open_at_login: ({ enabled }) => {
      openAtLogin = Boolean(enabled);
      return openAtLogin;
    },
    take_pending_select: () => null,
    zoom: ({ direction }) => {
      const i = ZOOM_STEPS.indexOf(zoom);
      if (direction === "in") zoom = ZOOM_STEPS[Math.min(i + 1, ZOOM_STEPS.length - 1)];
      else if (direction === "out") zoom = ZOOM_STEPS[Math.max(i - 1, 0)];
      else zoom = 1.25;
      sessionStorage.setItem("fake.zoom", String(zoom));
      emit("zoom", zoom);
      return zoom;
    },
    set_sidebar_width: ({ width }) => {
      sidebarWidth = Math.min(400, Math.max(180, Math.round(width as number)));
      sessionStorage.setItem("fake.sidebarWidth", String(sidebarWidth));
      return sidebarWidth;
    },
  };

  // Test controls.
  (window as unknown as Record<string, unknown>).__fake = {
    calls,
    /** An instance changes outside the app (e.g. `limactl start` in a terminal). */
    externalStatus(name: string, status: Status) {
      setStatus(name, status);
      publish();
    },
    externalCreate(name: string) {
      instances = [...instances, inst(name, "Stopped")].sort((a, b) => a.name.localeCompare(b.name));
      publish();
    },
    menu(id: string) {
      emit("menu", id);
    },
    select(name: string) {
      emit("select-instance", name);
    },
    /** Hold jobs before they finish until `release()`. */
    hold() {
      held = true;
    },
    release() {
      held = false;
      release?.();
      release = null;
    },
    /** What the file dialog returns next; null is Cancel. */
    pick(path: string | null) {
      picked = path;
    },
    /** Hold reads of YAML files; `releaseRead(path)` answers one. */
    holdReads(on: boolean) {
      holdReads = on;
    },
    releaseRead(path: string) {
      heldReads[path]?.();
      delete heldReads[path];
    },
    /** An action from the menu bar (Origin::Menu in the backend). */
    menuAction(name: string, action: "start" | "stop" | "restart") {
      origin = "menu";
      try {
        return commands[action]({ name });
      } finally {
        origin = "window";
      }
    },
    /** Open shell from the menu bar (the backend's open_shell). */
    menuShell(name: string) {
      commands.open_shell({ name });
    },
    /** The fake shells' sizes, as the backend's PTYs would have them. */
    shellSize(name: string) {
      const sh = shells[name];
      return sh ? { cols: sh.cols, rows: sh.rows } : null;
    },
    fixLima() {
      (window as unknown as { __fakeLimaFixed?: boolean }).__fakeLimaFixed = true;
    },
  };

  return {
    async invoke<T>(cmd: string, args: Record<string, unknown> = {}) {
      calls.push({ cmd, args });
      const fn = commands[cmd];
      if (!fn) throw `fake backend: no command ${cmd}`;
      await sleep(5);
      return (await fn(args)) as T;
    },
    async listen<T>(event: string, cb: (p: T) => void) {
      const set = listeners.get(event) ?? new Set();
      set.add(cb as Listener);
      listeners.set(event, set);
      return () => set.delete(cb as Listener);
    },
  };
}
