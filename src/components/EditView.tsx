import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import { api, errorText } from "@/lib/api";
import { actionNoun, tildify } from "@/lib/format";
import { act, stopEditing, useApp } from "@/lib/store";
import type { Fields, FormCheck, Instance } from "@/lib/types";
import { Header } from "./Header";
import { MountsEditor } from "./MountsEditor";
import { Button, Checkbox, NumberInput, Section } from "./ui";
import { YamlEditor } from "./YamlEditor";

/** Paths the form shows with `~`; Lima gets them back expanded. */
function useHomePaths() {
  const home = useApp((s) => s.info?.home ?? "");
  return {
    show: (p: string) => tildify(p, home),
    store: (p: string) => (home && (p === "~" || p.startsWith("~/")) ? home + p.slice(1) : p),
  };
}

export function EditView({ inst, mode }: { inst: Instance; mode: "form" | "yaml" }) {
  const broken = inst.status === "Broken";
  const effective = broken ? "yaml" : mode;
  const setMode = (m: "form" | "yaml") => useApp.setState({ editing: { name: inst.name, mode: m } });
  // Checked each time the editor opens (App keys this view by instance), and
  // kept while switching between Form and YAML.
  const [startAfter, setStartAfter] = useState(true);
  const footer = { startAfter, setStartAfter };
  return (
    <>
      <Header>
        <div className="flex items-center gap-2 text-[15px]">
          <button type="button" onClick={stopEditing} className="font-medium text-ink-3 hover:text-primary">
            {inst.name}
          </button>
          <span className="text-ink-4">/</span>
          <h1 className="m-0 text-[15px] font-semibold">Edit</h1>
        </div>
        {!broken && (
          <div role="group" aria-label="Editor mode" className="flex gap-[2px] rounded-[8px] bg-segment p-[2px]">
            {(["form", "yaml"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={effective === m}
                onClick={() => setMode(m)}
                className={cn(
                  "h-[26px] rounded-[6px] px-[14px] text-[12.5px]",
                  effective === m ? "bg-surface font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,0.12)]" : "font-medium text-ink-3",
                )}
              >
                {m === "form" ? "Form" : "YAML"}
              </button>
            ))}
          </div>
        )}
      </Header>
      {effective === "form" ? <FormEditor key={`f-${inst.name}`} inst={inst} footer={footer} /> : <YamlPane key={`y-${inst.name}`} inst={inst} footer={footer} />}
    </>
  );
}

type FooterState = { startAfter: boolean; setStartAfter: (v: boolean) => void };

/** Cancel and Save. A stopped VM can be started after saving (on by default);
    a running one is always restarted. `onSave` gets whether to start. */
function Footer({ inst, canSave, onSave, footer }: { inst: Instance; canSave: boolean; onSave: (start: boolean) => void; footer: FooterState }) {
  const running = inst.status === "Running";
  const stopped = inst.status === "Stopped";
  // An action from the menu bar can start while the editor is open; the draft stays, Save waits.
  const busy = useApp((s) => s.snap.busy[inst.name]);
  const start = stopped && footer.startAfter;
  return (
    <footer className="flex flex-none flex-wrap items-center justify-between gap-x-3 gap-y-[10px] border-t border-line bg-surface px-5 py-3">
      {busy ? (
        <span className="text-ink-3">{`Saving is paused until the ${actionNoun(busy)} finishes.`}</span>
      ) : running ? (
        <span className="text-ink-3">{`${inst.name} is running. Saving stops it, applies the changes and starts it again.`}</span>
      ) : stopped ? (
        <Checkbox checked={footer.startAfter} onChange={footer.setStartAfter} label="Start after saving">
          Start after saving
        </Checkbox>
      ) : (
        <span className="text-ink-3">Changes take effect at the next start.</span>
      )}
      <div className="flex gap-2">
        <Button onClick={stopEditing}>Cancel</Button>
        <Button variant="primary" disabled={!canSave || Boolean(busy)} onClick={() => onSave(start)}>
          {running ? "Save and restart" : start ? "Save and start" : "Save"}
        </Button>
      </div>
    </footer>
  );
}

function FormEditor({ inst, footer }: { inst: Instance; footer: FooterState }) {
  const paths = useHomePaths();
  const [before, setBefore] = useState<Fields | null>(null);
  const [fields, setFields] = useState<Fields | null>(null);
  const [check, setCheck] = useState<FormCheck>({ errors: [], command: null });

  useEffect(() => {
    api.editFields(inst.name).then((f) => {
      setBefore(f);
      setFields(f);
    });
  }, [inst.name]);

  // The backend checks the form and builds the command (core::edit).
  const stored = useMemo(
    () => fields && { ...fields, mounts: fields.mounts.map((m) => ({ ...m, location: paths.store(m.location) })) },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fields],
  );
  useEffect(() => {
    if (!stored) return;
    let live = true;
    api.checkEditForm(inst.name, stored).then((c) => live && setCheck(c), (e) => live && setCheck({ errors: [{ field: "form", message: errorText(e) }], command: null }));
    return () => {
      live = false;
    };
  }, [inst.name, stored]);

  if (!fields || !before || !stored) return <div className="flex-auto bg-canvas" />;
  const err = (f: string) => check.errors.find((e) => e.field === f);
  const set = (patch: Partial<Fields>) => setFields({ ...fields, ...patch });
  const canSave = check.errors.length === 0 && Boolean(check.command);

  const resource = (field: "cpus" | "memoryGib" | "diskGib", label: string, step: number) => {
    const changed = fields[field] !== before[field];
    const e = err(field);
    return (
      <div className="flex flex-col gap-1 border-b border-line-soft px-[14px] py-[7px] last:border-b-0">
        <label className="flex min-h-[30px] items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            {label}
            {changed && <span className="text-[12px] text-primary">was {before[field]}</span>}
          </span>
          <NumberInput label={label} value={fields[field]} step={step} changed={changed} invalid={Boolean(e)} onChange={(v) => set({ [field]: v })} />
        </label>
        {e && <div className="text-right text-[12px] text-bad-ink">{e.message}</div>}
      </div>
    );
  };

  return (
    <>
      <div className="flex min-h-0 flex-auto flex-col gap-[22px] overflow-y-auto bg-canvas px-6 py-[22px]">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(340px,100%),1fr))] gap-[22px]">
          <Section title="Resources">
            <div className="flex flex-col rounded-[10px] border border-line bg-surface">
              {resource("cpus", "CPUs", 1)}
              {resource("memoryGib", "Memory (GiB)", 0.5)}
              {resource("diskGib", "Disk (GiB)", 1)}
            </div>
          </Section>
          <Section title="Mounts">
            <MountsEditor
              mounts={fields.mounts.map((m) => ({ ...m, location: paths.show(m.location) }))}
              onChange={(mounts) => set({ mounts })}
              errors={check.errors}
              display={(p) => p}
            />
          </Section>
        </div>
        <Section title="Will run">
          <div className="selectable overflow-x-auto rounded-[10px] border border-line bg-surface px-[14px] py-[10px] font-mono text-[12px] leading-[1.7] whitespace-pre-wrap text-ink-2">
            {check.command ?? <span className="text-ink-4">Nothing has changed yet.</span>}
          </div>
        </Section>
      </div>
      <Footer inst={inst} canSave={canSave} footer={footer} onSave={(start) => act(() => api.saveEdit(inst.name, stored, start))} />
    </>
  );
}

function YamlPane({ inst, footer }: { inst: Instance; footer: FooterState }) {
  const [original, setOriginal] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  // The text the last finished validation was for; anything else is still being checked.
  const [checked, setChecked] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    api.readYaml(inst.name).then(
      (t) => {
        setOriginal(t);
        setText(t);
      },
      (e) => setLoadError(errorText(e)),
    );
  }, [inst.name]);

  useEffect(() => {
    if (original === null) return;
    const id = ++seq.current;
    const t = setTimeout(() => {
      api.validateYaml(text).then(
        (e) => {
          if (id !== seq.current) return;
          setError(e);
          setChecked(text);
        },
        (e) => {
          if (id !== seq.current) return;
          setError(errorText(e));
          setChecked(text);
        },
      );
    }, 400);
    return () => clearTimeout(t);
  }, [text, original]);

  if (loadError) return <div className="flex-auto bg-canvas p-6 text-bad-ink">{loadError}</div>;
  if (original === null) return <div className="flex-auto bg-canvas" />;
  const changed = text !== original;
  const checking = checked !== text;
  return (
    <>
      <div className="flex min-h-0 flex-auto flex-col gap-3 bg-canvas px-6 py-5">
        <div className="min-h-0 flex-auto overflow-hidden rounded-[10px] border border-line bg-surface">
          <YamlEditor value={original} onChange={setText} error={error} />
        </div>
        <div aria-live="polite" className={cn("min-h-[20px] font-mono text-[12px]", error ? "text-bad-ink" : "text-ink-4")}>
          {error ? error : checking ? "Checking…" : "limactl validate: OK"}
        </div>
      </div>
      <Footer inst={inst} canSave={changed && !error && !checking} footer={footer} onSave={(start) => act(() => api.saveYaml(inst.name, text, start))} />
    </>
  );
}
