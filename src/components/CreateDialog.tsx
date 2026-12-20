import { useEffect, useMemo, useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { cn } from "cn";
import { api, errorText, pickYamlFile } from "@/lib/api";
import { useHomePaths } from "@/lib/homePaths";
import { act, openDialog, select, useApp } from "@/lib/store";
import type { Fields, FormCheck } from "@/lib/types";
import { MountsEditor } from "./MountsEditor";
import { Button, Checkbox, Modal, NumberInput, TextInput } from "./ui";

/** Templates shown first; "Show all" lists everything `limactl` knows. */
const FEATURED = ["default", "docker", "ubuntu", "debian", "fedora", "alpine"];
const DESCRIPTIONS: Record<string, string> = {
  default: "Ubuntu with containerd",
  docker: "Ubuntu with rootless Docker",
  ubuntu: "Ubuntu",
  debian: "Debian",
  fedora: "Fedora",
  alpine: "Alpine Linux, small and quick to boot",
  podman: "Fedora with Podman",
  k3s: "Kubernetes (k3s)",
  "ubuntu-lts": "Ubuntu LTS",
};

// No mounts: a new VM from a template sees none of the host's folders until the user adds one.
const NEW_VM: Fields = { cpus: 4, memoryGib: 4, diskGib: 100, mounts: [] };

export function CreateDialog() {
  const open = useApp((s) => s.dialog?.kind === "create");
  return (
    <Modal open={open} onOpenChange={(o) => !o && openDialog(null)} title="New VM" className="h-[620px] w-[820px]">
      {open && <CreateForm />}
    </Modal>
  );
}

/** The user's own YAML file. Lima reads it: `fields` is what the file asks
    for, `error` why Lima can't load it, and neither while it is being read. */
type YamlFile = { path: string; fields: Fields | null; error: string | null };

const fileName = (path: string) => path.split("/").pop() ?? path;

function CreateForm() {
  const paths = useHomePaths();
  const [all, setAll] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [template, setTemplate] = useState("default");
  const [file, setFile] = useState<YamlFile | null>(null);
  // Counts the choices of a source, so a late answer about an earlier file is dropped.
  const choice = useRef(0);
  const [name, setName] = useState("");
  const nameTouched = useRef(false);
  const [fields, setFields] = useState<Fields>(NEW_VM);
  const [startAfter, setStartAfter] = useState(true);
  const [check, setCheck] = useState<FormCheck>({ errors: [], command: null });
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    api.listTemplates().then(setAll, (e) => setLoadError(errorText(e)));
  }, []);

  const ready = !file || file.fields !== null;
  const templateArg = file ? file.path : `template:${template}`;
  const base = file ? fileName(file.path).replace(/\.ya?ml$/, "").replace(/[^A-Za-z0-9._-]/g, "-") : template.replace(/\//g, "-");

  useEffect(() => {
    if (nameTouched.current) return;
    let live = true;
    api.suggestName(base).then((n) => live && !nameTouched.current && setName(n));
    return () => {
      live = false;
    };
  }, [base]);

  const stored = useMemo(
    () => paths.storeAll(fields),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fields],
  );
  const fileFields = file?.fields ?? null;
  const req = useMemo(() => ({ name, template: templateArg, fileFields, fields: stored, startAfter }), [name, templateArg, fileFields, stored, startAfter]);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    api.checkCreateForm(req).then((c) => live && setCheck(c));
    return () => {
      live = false;
    };
  }, [req, ready]);

  const err = (f: string) => check.errors.find((e) => e.field === f)?.message;
  const featured = FEATURED.filter((t) => all.length === 0 || all.includes(t));
  const listed = showAll ? all.filter((t) => !t.startsWith("experimental/")) : featured;

  const pickFile = async () => {
    const path = await pickYamlFile();
    if (!path) return;
    const mine = ++choice.current;
    setFile({ path, fields: null, error: null });
    try {
      const asked = await api.fileFields(path);
      if (mine !== choice.current) return;
      setFields(paths.showAll(asked));
      setFile({ path, fields: asked, error: null });
    } catch (e) {
      if (mine === choice.current) setFile({ path, fields: null, error: errorText(e) });
    }
  };

  const pickTemplate = (t: string) => {
    choice.current++;
    // The file's sizes and mounts go with it; edits stay between templates.
    if (file) setFields(NEW_VM);
    setFile(null);
    setTemplate(t);
  };

  const create = async () => {
    const ok = await act(() => api.create(req));
    if (ok) {
      openDialog(null);
      select(name.trim());
    }
  };

  return (
    <div className="flex h-full min-h-0">
      <nav aria-label="Templates" className="flex w-[min(230px,38%)] flex-none flex-col gap-4 overflow-y-auto border-r border-line bg-sidebar p-3">
        <div className="flex flex-col gap-px">
          <div className="px-2 pb-1 text-[11.5px] font-semibold text-ink-4">Lima templates</div>
          {loadError && <div className="px-2 text-[12px] text-bad-ink">{loadError}</div>}
          {listed.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={!file && template === t}
              onClick={() => pickTemplate(t)}
              className={cn(
                "flex h-8 flex-none items-center rounded-[7px] px-2 text-left font-mono text-[12.5px]",
                !file && template === t ? "bg-selected font-medium text-ink" : "text-ink-2 hover:bg-selected/60",
              )}
            >
              {t}
            </button>
          ))}
          {all.length > featured.length && (
            <button type="button" onClick={() => setShowAll(!showAll)} className="h-8 rounded-[7px] px-2 text-left text-[12.5px] text-primary hover:bg-selected/60">
              {showAll ? "Show fewer" : "Show all…"}
            </button>
          )}
        </div>
        <div className="mt-auto flex flex-col gap-1">
          {file && (
            <div className="truncate rounded-[7px] bg-selected px-2 py-[6px] font-mono text-[11.5px]" title={file.path}>
              {fileName(file.path)}
            </div>
          )}
          <Button variant="ghost" icon={<FileUp size={15} />} onClick={pickFile} className="justify-start">
            Use a YAML file…
          </Button>
        </div>
      </nav>
      <div className="flex min-w-0 flex-auto flex-col">
        <div className="flex min-h-0 flex-auto flex-col gap-[18px] overflow-y-auto px-6 py-5">
          <header className="flex flex-col gap-1">
            <h1 className="m-0 text-[15px] font-semibold tracking-[-0.01em]">New VM</h1>
            <p className="m-0 font-mono text-[12px] break-words text-ink-4">
              {file ? paths.show(file.path) : `template:${template}`}
              {!file && DESCRIPTIONS[template] && <span className="font-sans"> · {DESCRIPTIONS[template]}</span>}
            </p>
            {fileFields && <p className="m-0 text-[12.5px] text-ink-3">These values come from the file. Lima gets only what you change here.</p>}
          </header>
          {file && !fileFields ? (
            file.error === null ? (
              <p role="status" className="m-0 break-words text-ink-3">{`Reading ${fileName(file.path)}…`}</p>
            ) : (
              <div role="alert" className="flex flex-col gap-1">
                <p className="m-0 font-medium break-words">{`Lima can't load ${fileName(file.path)}`}</p>
                <p className="selectable m-0 font-mono text-[12px] break-words whitespace-pre-wrap text-bad-ink">{file.error}</p>
              </div>
            )
          ) : (
            <>
          <div className="flex flex-col rounded-[10px] border border-line">
            <label className="flex min-h-[44px] items-center justify-between gap-3 border-b border-line-soft py-[7px] pr-2 pl-[14px]">
              Name
              <span className="flex min-w-0 flex-col items-end gap-1">
                <TextInput
                  aria-label="Name"
                  value={name}
                  invalid={Boolean(err("name"))}
                  onChange={(e) => {
                    nameTouched.current = true;
                    setName(e.target.value);
                  }}
                  className="w-[220px] max-w-full font-mono text-[12.5px]"
                />
              </span>
            </label>
            {err("name") && <div className="border-b border-line-soft px-[14px] py-1 text-right text-[12px] text-bad-ink">{err("name")}</div>}
            {(
              [
                ["cpus", "CPUs", 1],
                ["memoryGib", "Memory (GiB)", 0.5],
                ["diskGib", "Disk (GiB)", 1],
              ] as const
            ).map(([f, label, step]) => (
              <div key={f} className="flex flex-col border-b border-line-soft last:border-b-0">
                <label className="flex min-h-[44px] items-center justify-between gap-3 py-[7px] pr-2 pl-[14px]">
                  {label}
                  <NumberInput label={label} value={fields[f]} step={step} invalid={Boolean(err(f))} onChange={(v) => setFields({ ...fields, [f]: v })} />
                </label>
                {err(f) && <div className="px-[14px] pb-2 text-right text-[12px] text-bad-ink">{err(f)}</div>}
              </div>
            ))}
          </div>
          <section className="flex flex-col gap-2">
            <h2 className="m-0 px-1 text-[12px] font-semibold text-ink-4">Mounts</h2>
            <MountsEditor mounts={fields.mounts} onChange={(mounts) => setFields({ ...fields, mounts })} errors={check.errors} display={paths.show} />
          </section>
            </>
          )}
        </div>
        <footer className="flex flex-none items-center justify-between gap-3 border-t border-line bg-surface px-5 py-3">
          <Checkbox checked={startAfter} onChange={setStartAfter}>
            Start after creating
          </Checkbox>
          <div className="flex gap-2">
            <Button onClick={() => openDialog(null)}>Cancel</Button>
            <Button variant="primary" disabled={!ready || check.errors.length > 0 || !name.trim()} onClick={create}>
              Create VM
            </Button>
          </div>
        </footer>
      </div>
    </div>
  );
}
