// The hero demo: a pretend LimaDeck whose VMs are the lime's segments. All of
// it is local state; nothing here talks to Lima. The wording follows the app
// (src/components, core/src/menu.rs), so change it here when it changes there.
(() => {
  // One segment of the lime, pointing up, in a 32x32 box (src/components/Logo.tsx).
  const W = "M16 12.8L12.27 6.29A10.4 10.4 0 0 1 19.73 6.29Z";
  const fileCard = document.querySelector("#dev-yaml").outerHTML.replace(' id="dev-yaml"', "");
  const $ = (s) => document.querySelector(s);
  const vm = (name, status) => ({ name, status, cpus: 4, mem: 4, log: null, title: "", term: "", shell: false });
  const vms = [vm("default", "Running"), vm("docker", "Running"), vm("web", "Stopped"), vm("debian", "Stopped"), vm("k3s", "Stopped")];
  const S = { sel: "default", view: "details", app: "open", sub: null, draft: null, dlg: null };
  const get = (n) => vms.find((v) => v.name === n);
  const cur = () => get(S.sel);
  const busy = (v) => v.status.endsWith("ing") && v.status !== "Running";
  const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const dot = (s) => `<i class="d d-${s.toLowerCase()}"></i>`;
  const btn = (a, t, c = "", dis = false) => `<button type="button" class="b ${c}" data-a="${a}" ${dis ? "disabled" : ""}>${t}</button>`;
  const startLines = (n) => [
    `$ limactl start ${n} --tty=false --progress`,
    `INFO[0001] Using the existing instance "${n}"`,
    `INFO[0002] Starting the instance "${n}" with VM driver "vz"`,
    `INFO[0004] Waiting for the essential requirement 1 of 2: "ssh"`,
    `INFO[0009] READY. Run \`limactl shell ${n}\` to open the shell.`,
  ];
  const stopLines = (n) => [
    `$ limactl stop ${n} --tty=false`,
    `INFO[0001] Sending SIGINT to hostagent process`,
    `INFO[0002] Waiting for the instance to shut down`,
  ];

  const log0 = startLines("default");
  Object.assign(vms[0], { log: log0, title: "Started in 9 s" });

  // Each phase sets a status and prints its lines; the last one settles.
  function run(v, phases, end, title) {
    if (busy(v)) return;
    v.log = [];
    v.shell = false;
    v.term = "";
    const steps = phases.flatMap(([status, lines, after]) =>
      lines.map((l, i) => ({ status, l, after: i === lines.length - 1 ? after : null })),
    );
    const tick = () => {
      const s = steps.shift();
      if (!s) {
        v.status = end;
        v.title = title;
        return draw();
      }
      v.status = s.status;
      v.title = s.status + "…";
      v.log.push(s.l);
      if (s.after) s.after();
      draw();
      setTimeout(tick, 430);
    };
    tick();
  }
  const start = (v) => run(v, [["Starting", startLines(v.name)]], "Running", "Started in 9 s");
  const stop = (v) => run(v, [["Stopping", stopLines(v.name)]], "Stopped", "Stopped in 2 s");
  const restart = (v) =>
    run(
      v,
      [
        ["Stopping", stopLines(v.name)],
        ["Starting", startLines(v.name)],
      ],
      "Running",
      "Restarted in 11 s",
    );
  const setExpr = (v, d) =>
    [d.cpus !== v.cpus && `.cpus = ${d.cpus}`, d.mem !== v.mem && `.memory = "${d.mem}GiB"`].filter(Boolean).join(" | ");
  function save(v, d) {
    const cmd = `$ limactl edit ${v.name} --tty=false --set '${setExpr(v, d)}'`,
      on = v.status === "Running";
    const apply = () => {
      v.cpus = d.cpus;
      v.mem = d.mem;
    };
    run(
      v,
      [
        ...(on ? [["Stopping", stopLines(v.name)]] : []),
        ["Starting", [cmd, `INFO[0001] Instance "${v.name}" configuration edited`], apply],
        ["Starting", startLines(v.name)],
      ],
      "Running",
      on ? "Saved and restarted" : "Saved and started",
    );
  }
  function create(name, tpl) {
    const v = vm(name, "Stopped"),
      yaml = tpl === "yaml";
    // What dev.yaml asks for.
    if (yaml) Object.assign(v, { yaml, cpus: 6, mem: 8 });
    vms.push(v);
    S.sel = name;
    S.view = "details";
    run(
      v,
      [
        [
          "Creating",
          [
            `$ limactl create --tty=false --name ${name} ${yaml ? PATH : `--set '.cpus = 4 | …' template:${tpl}`}`,
            "INFO[0001] Attempting to download the image",
            "INFO[0006] Downloaded the image",
          ],
        ],
        [
          "Starting",
          yaml
            ? [
                ...startLines(name).slice(0, 4),
                `INFO[0031] Waiting for the final requirement 1 of 1: "boot scripts must have finished"`,
                startLines(name)[4].replace("0009", "0058"),
              ]
            : startLines(name),
        ],
      ],
      "Running",
      "Created and started",
    );
  }
  const PATH = "~/code/api/dev.yaml";
  const chips = (v) => (v.yaml ? ["which node", "nproc", "ls /Users/me/code/api"] : ["uname -a", "nproc", "ls /Users"]);
  const out = {
    "which node": () => "/usr/bin/node",
    "uname -a": (v) => `Linux lima-${v.name} 6.12.0 #1 SMP aarch64 GNU/Linux`,
    nproc: (v) => String(v.cpus),
    "ls /Users/me/code/api": () => "dev.yaml  package.json  server.js",
    "ls /Users": () => "ls: cannot access '/Users': No such file or directory",
  };
  const ps = (v) => `<s>me@lima-${v.name}</s>:~$ `;

  /* ---- the lime ---- */
  const svg = $("#slice");
  let segN = svg.querySelectorAll('[data-a^="seg:"]').length;
  function drawLime() {
    if (segN !== vms.length) {
      segN = vms.length;
      svg.innerHTML =
        `<circle cx="16" cy="16" r="14.9" fill="#fff" stroke="#2e6f1e" stroke-width="1.4"/>` +
        [0, 1, 2, 3, 4, 5]
          .map((i) => {
            const a = ((i * 60 - 90) * Math.PI) / 180,
              x = 16 + 7.9 * Math.cos(a),
              y = 16 + 7.9 * Math.sin(a),
              v = vms[i];
            const shape = `<g transform="rotate(${i * 60} 16 16)"><path class="ring" d="${W}"/><path class="pale" d="${W}"/>${v ? `<path class="juice" d="${W}"/>` : ""}</g>`;
            return v
              ? `<g class="seg" data-a="seg:${v.name}" tabindex="0" role="button">${shape}<text x="${x}" y="${y}" class="n">${v.name}</text><text x="${x}" y="${y + 1.15}" class="s"></text></g>`
              : `<g class="seg empty" data-a="new" tabindex="0" role="button" aria-label="New VM">${shape}<text x="${x}" y="${y + 0.2}" class="plus">+</text><text x="${x}" y="${y + 1.5}" class="s">New VM</text></g>`;
          })
          .join("");
      svg.getBoundingClientRect(); // so a new segment fills instead of appearing full
    }
    svg.querySelectorAll('[data-a^="seg:"]').forEach((g, i) => {
      const v = vms[i];
      g.setAttribute("class", `seg ${v.status.toLowerCase()}${S.app === "open" && v.name === S.sel ? " sel" : ""}`);
      g.setAttribute("aria-label", `${v.name}, ${v.status}`);
      g.querySelector(".s").textContent = v.status;
    });
  }

  /* ---- the window ---- */
  const box = (t, rows) => `<div class="sec"><h6>${t}</h6><div class="box">${rows.map((r) => `<div>${r}</div>`).join("")}</div></div>`;
  const kv = (a, b) => `<span>${a}</span><code>${b}</code>`;
  const MOUNT = kv("~/code/api", "writable"); // dev.yaml's
  const stat = (v) =>
    `<span class="st ${busy(v) ? "busy" : ""}">${busy(v) ? '<i class="spin"></i>' : dot(v.status)}<span>${v.status}${busy(v) ? "…" : ""}</span></span>`;
  function main(v) {
    if (S.view === "edit") {
      const d = S.draft,
        ex = setExpr(v, d);
      const st = (k, label, was, min, max) =>
        `<span>${label}${d[k] !== was ? ` <q>was ${was}</q>` : ""}</span><div class="step ${d[k] !== was ? "ch" : ""}"><button type="button" data-a="dec:${k}" aria-label="Less ${label}" ${d[k] <= min ? "disabled" : ""}>−</button><code>${d[k]}</code><button type="button" data-a="inc:${k}" aria-label="More ${label}" ${d[k] >= max ? "disabled" : ""}>+</button></div>`;
      return `<header><strong>Edit ${v.name}</strong>${stat(v)}</header><div class="cv">${box("Resources", [st("cpus", "CPUs", v.cpus, 1, 12), st("mem", "Memory (GiB)", v.mem, 1, 32), kv("Disk (GiB)", "100")])}<div class="sec"><h6>Will run</h6><div class="box cmd" aria-live="polite">${ex ? `limactl edit ${v.name} --set '${ex}'` : '<span class="muted">Nothing has changed yet.</span>'}</div></div></div><div class="foot">${btn("details", "Cancel")}${btn("save", v.status === "Running" ? "Save and restart" : "Save and start", "p", !ex)}</div>`;
    }
    if (S.view === "shell")
      return `<header><strong>${v.name}</strong><span class="mono">limactl shell</span><div class="bt">${btn("details", "Details")}${btn("endshell", "End session")}</div></header><div class="cv"><pre class="term" tabindex="0" aria-label="Terminal for ${v.name}">${v.term}${ps(v)}</pre><div class="chips">Try ${chips(
        v,
      )
        .map((c) => `<button type="button" data-a="sh:${c}">${c}</button>`)
        .join("")}</div></div>`;
    const on = v.status === "Running",
      b = busy(v);
    return `<header><strong>${v.name}</strong>${stat(v)}<div class="bt">${on ? btn("shell", "Open shell", "p") + btn("stop", "Stop") : btn("start", "Start", "p", b)}${btn("edit", "Edit", "", b)}</div></header><div class="cv"><div class="two">${box("General", [kv("Directory", `~/.lima/${v.name}`), kv("VM type", "vz"), kv("SSH", on ? "127.0.0.1:60022" : "–")])}${box("Resources", [kv("CPUs", v.cpus), kv("Memory", `${v.mem} GiB`), kv("Disk", "100 GiB")])}</div>${v.yaml ? `<div class="two">${box("Port forwards", [kv("guest :3000", "127.0.0.1:3000")])}${box("Mounts", [MOUNT])}</div>` : box("Mounts", ['<span class="muted">No host folders are mounted.</span>'])}</div>${v.log ? `<div class="out"><p class="${b ? "busy" : ""}">${v.title}</p><pre>${v.log.map((l) => (l.includes("READY") ? `<u>${esc(l)}</u>` : esc(l))).join("\n")}</pre></div>` : ""}`;
  }
  const TPL = [
    ["ubuntu", "Ubuntu"],
    ["fedora", "Fedora"],
    ["alpine", "Alpine"],
  ];
  const nameError = (n) =>
    !n
      ? "Enter a name."
      : !/^[a-z0-9]+([-_.][a-z0-9]+)*$/i.test(n)
        ? "Use letters, digits, and single '-', '_' or '.' between them."
        : n.length > 12
          ? "Keep it to 12 characters in this demo."
          : get(n)
            ? `An instance named ${n} already exists.`
            : "";
  function dialog() {
    if (!S.dlg) return "";
    if (vms.length >= 6)
      return `<div class="dlg"><form><h5>This lime is full</h5><div>The one on this page has six segments. In the app you can have as many VMs as you like.</div><div class="bt">${btn("close-dlg", "OK", "p")}</div></form></div>`;
    const d = S.dlg,
      e = nameError(d.name);
    return `<div class="dlg"><form role="dialog" aria-label="New VM"><h5>New VM</h5><div class="seg3">${TPL.map(([k, l]) => `<button type="button" data-a="tpl:${k}" aria-pressed="${d.tpl === k}">${l}</button>`).join("")}</div><button type="button" class="use" data-a="tpl:yaml" aria-pressed="${d.tpl === "yaml"}">${d.tpl === "yaml" ? PATH : "Use a YAML file…"}</button><label>Name<input id="nm" value="${esc(d.name).replace(/"/g, "&quot;")}" autocomplete="off" spellcheck="false" aria-describedby="er"></label><div class="er" id="er">${e}</div>${d.tpl === "yaml" ? box("From the file", [kv("CPUs", 6), kv("Memory", "8 GiB"), MOUNT]) : box("Mounts", ['<span class="muted">No host folders are mounted.</span>'])}<div class="bt">${btn("close-dlg", "Cancel")}<button type="button" class="b p" id="mk" data-a="mk" ${e ? "disabled" : ""}>Create VM</button></div></form></div>`;
  }
  const w = $("#w"),
    tray = $("#tray"),
    side = $("#side");
  function drawWindow() {
    w.classList.toggle("off", S.app !== "open");
    const v = cur();
    if (S.view === "shell" && v.status !== "Running") S.view = "details";
    w.innerHTML = `<aside><div class="tl"><button data-a="close" aria-label="Close the window" title="Close the window"></button><b></b><b></b></div><div class="inst">Instances<button data-a="new" aria-label="New VM" title="New VM">+</button></div>${vms.map((x) => `<button class="row ${x === v ? "sel" : ""}" data-a="row:${x.name}">${dot(x.status === "Creating" ? "Starting" : x.status)}<em>${x.name}</em><small>${x.status}</small></button>`).join("")}<div class="ver">limactl 2.3.0</div></aside><main>${main(v)}${dialog()}</main>`;
    w.querySelectorAll(".out pre,.term").forEach((p) => (p.scrollTop = p.scrollHeight));
  }

  /* ---- the menu bar ---- */
  const tpl = `<svg width="18" height="18" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="none" stroke="#000" stroke-width="2.6"/>${[0, 1, 2, 3, 4, 5].map((i) => `<path d="${W}" transform="rotate(${i * 60} 16 16)"/>`).join("")}</svg>`;
  function drawTray() {
    tray.classList.toggle("on", S.app === "tray");
    const mi = (a, t, dis) => `<button data-a="${a}" ${dis ? "disabled" : ""}>${t}</button>`;
    const i = vms.findIndex((v) => v.name === S.sub),
      v = vms[i];
    tray.innerHTML = `<div class="mb"><i>${tpl}</i><span>9:41</span></div><div class="menu m1">${vms.map((x) => `<button data-a="sub:${x.name}" aria-expanded="${x.name === S.sub}"><span>${x.name} — ${x.status}</span><span>›</span></button>`).join("")}<hr>${mi("open", "Open LimaDeck")}${mi("quit", "Quit LimaDeck")}</div>${v ? `<div class="menu m2" style="top:${38 + i * 26}px">${v.status === "Running" || v.status === "Stopping" ? mi("t:stop", "Stop", busy(v)) + mi("t:restart", "Restart", busy(v)) + mi("t:shell", "Open Shell", busy(v)) : mi("t:start", "Start", busy(v))}<hr>${mi("t:show", "Show in LimaDeck")}</div>` : ""}`;
  }
  const phone = matchMedia("(max-width:899px)");
  function drawStrip() {
    const v = cur(),
      b = busy(v),
      on = v.status === "Running";
    $("#strip").innerHTML =
      `<div class="top-row"><strong>${v.name}</strong>${stat(v)}<button data-a="${on ? "stop" : "start"}" ${b ? "disabled" : ""}>${on || v.status === "Stopping" ? "Stop" : "Start"}</button></div><pre>${(() => {
        const l = v.log || [],
          c = l.findLastIndex((x) => x[0] === "$");
        return c < 0 ? [] : [l[c], ...l.slice(c + 1).slice(-2)];
      })()
        .map((l) => `<span>${esc(l)}</span>`)
        .join("")}</pre>`;
  }
  phone.addEventListener("change", () => {
    S.app = "open";
    S.dlg = null;
    S.view = "details";
    draw();
  });
  let sideKey = "";
  function drawSide() {
    const n = vms.filter((v) => v.status === "Running").length,
      count = n === 1 ? "1 VM is" : `${n} VMs are`;
    if (phone.matches) {
      const html = `<h3>Press a segment to start a VM.</h3><p>In the Mac app you can also edit it, open a shell, or quit. Your VMs keep running when you do.</p>`;
      if (html !== sideKey) side.innerHTML = sideKey = html;
      return;
    }
    const yv = S.app === "open" && S.view !== "edit" && cur().yaml;
    if (S.dlg && S.dlg.tpl === "yaml" && vms.length < 6) {
      const html = `<h3>The file you picked</h3>${fileCard}`;
      if (html !== sideKey) side.innerHTML = sideKey = html;
      return;
    }
    const t =
      yv && cur().status === "Running"
        ? ["Your file is now a VM.", "Node is installed, your code is mounted and port 3000 is forwarded. Open a shell and check.", ""]
        : S.app === "open"
          ? ["Press a segment<br>to start a VM.", "Then edit it, open a shell, or close the window and see what stays lit.", ""]
          : S.app === "tray"
            ? [
                n ? `The window is closed.<br>${count} still running.` : "The window is closed.",
                "LimaDeck stays in the menu bar. Pick a VM there to start or stop it.",
                "",
              ]
            : [
                n ? `You quit LimaDeck.<br>${count} still running.` : "You quit LimaDeck.",
                "The app never stops a VM unless you ask it to.",
                `<button data-a="open">Open LimaDeck</button>`,
              ];
    const html = `<h3>${t[0]}</h3><p>${t[1]}</p>${t[2]}`;
    if (html !== sideKey) side.innerHTML = sideKey = html;
  }
  function draw() {
    const f = document.activeElement,
      key = f && f.dataset && f.dataset.a,
      nm = f && f.id === "nm" && f.selectionStart;
    drawLime();
    drawWindow();
    drawTray();
    drawStrip();
    drawSide();
    if (nm !== false && $("#nm")) {
      $("#nm").focus();
      $("#nm").setSelectionRange(nm, nm);
    } else if (key) {
      const k = [...document.querySelectorAll("[data-a]")].find((e) => e.dataset.a === key && e.tagName === f.tagName);
      if (k) k.focus({ preventScroll: true });
    }
  }
  const show = (n, view = "details") => {
    S.sel = n;
    S.view = view;
    S.app = "open";
    S.sub = null;
  };
  const acts = {
    seg: (n) => {
      const v = get(n);
      if (S.app === "tray" && v.status === "Stopped") return start(v);
      show(n);
      if (v.status === "Stopped") start(v);
    },
    row: (n) => {
      show(n, S.view === "shell" && get(n).shell ? "shell" : "details");
    },
    start: () => start(cur()),
    stop: () => stop(cur()),
    edit: () => {
      S.draft = { cpus: cur().cpus, mem: cur().mem };
      S.view = "edit";
    },
    details: () => {
      S.view = "details";
    },
    inc: (k) => {
      S.draft[k] += k === "mem" ? 1 : 1;
    },
    dec: (k) => {
      S.draft[k] -= 1;
    },
    save: () => {
      const d = S.draft;
      S.view = "details";
      save(cur(), d);
    },
    shell: () => {
      cur().shell = true;
      S.view = "shell";
    },
    endshell: () => {
      cur().shell = false;
      cur().term = "";
      S.view = "details";
    },
    sh: (c) => {
      const v = cur();
      v.term += ps(v) + c + "\n" + out[c](v) + "\n";
    },
    send: async () => {
      const url = location.protocol.startsWith("http") ? location.href.split("#")[0] : "https://github.com/abogoyavlensky/limadeck";
      try {
        if (navigator.share) await navigator.share({ title: "LimaDeck", url });
        else {
          await navigator.clipboard.writeText(url);
          $(".send").textContent = "Link copied";
        }
      } catch {}
    },
    new: () => {
      if (phone.matches) {
        if (vms.length < 6) create("ubuntu", "ubuntu");
        return;
      }
      S.app = "open";
      S.view = "details";
      S.dlg = { tpl: "ubuntu", name: "ubuntu" };
    },
    tpl: (k) => {
      const d = S.dlg;
      if (d.name === "dev" || TPL.some(([t]) => t === d.name)) d.name = k === "yaml" ? "dev" : k;
      d.tpl = k;
    },
    yaml: () => {
      if (phone.matches) {
        const made = vms.find((v) => v.yaml);
        if (made) S.sel = made.name;
        else if (vms.length < 6) create("dev", "yaml");
        else {
          vms.pop();
          segN = 0;
          S.sel = "default";
          create("dev", "yaml");
        }
        $("#slice").scrollIntoView({ block: "start", behavior: "smooth" });
        return;
      }
      const made = vms.find((v) => v.yaml);
      if (made) show(made.name);
      else {
        acts.new();
        acts.tpl("yaml");
      }
      $("#w").scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
    },
    mk: () => {
      const d = S.dlg;
      if (!d || nameError(d.name) || vms.length >= 6) return;
      S.dlg = null;
      create(d.name, d.tpl);
    },
    "close-dlg": () => {
      S.dlg = null;
    },
    close: () => {
      S.app = "tray";
      S.dlg = null;
      S.sub = null;
    },
    open: () => {
      S.app = "open";
      S.view = "details";
    },
    quit: () => {
      S.app = "quit";
      S.sub = null;
    },
    sub: (n) => {
      S.sub = S.sub === n ? null : n;
    },
    t: (a) => {
      const v = get(S.sub);
      if (a === "show") return show(v.name);
      if (a === "shell") {
        v.shell = true;
        return show(v.name, "shell");
      }
      ({ start, stop, restart })[a](v);
    },
  };
  const act = (a) => {
    const i = a.indexOf(":");
    acts[i < 0 ? a : a.slice(0, i)](a.slice(i + 1));
    draw();
  };
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-a]");
    if (t && !t.disabled) act(t.dataset.a);
  });
  document.addEventListener("keydown", (e) => {
    const g = e.target.closest && e.target.closest("g[data-a]");
    if (g && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      act(g.dataset.a);
    }
    if (e.key === "Enter" && e.target.id === "nm") {
      e.preventDefault();
      act("mk");
    }
    if (e.key === "Escape" && S.dlg) act("close-dlg");
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "nm") {
      S.dlg.name = e.target.value;
      const er = nameError(S.dlg.name);
      $("#er").textContent = er;
      $("#mk").disabled = !!er;
    }
  });
  document.addEventListener("submit", (e) => e.preventDefault());
  draw();
})();
