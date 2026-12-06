import { FileCode, Pencil, Play, RotateCw, Square, SquareTerminal, Trash2 } from "lucide-react";
import { busyLabel, seconds, tildify } from "@/lib/format";
import { api } from "@/lib/api";
import { STOP_PATIENCE_MS, useNow } from "@/lib/run";
import { act, openDialog, startEditing, useApp } from "@/lib/store";
import type { Instance } from "@/lib/types";
import { Header, Title } from "./Header";
import { OutputPanel } from "./OutputPanel";
import { Button, Card, Row, Section, Spinner, StatusDot } from "./ui";

export function Detail({ inst }: { inst: Instance }) {
  const home = useApp((s) => s.info?.home);
  const busy = useApp((s) => s.snap.busy[inst.name]);
  const run = useApp((s) => s.runs[inst.name]);
  const live = Boolean(busy);
  const now = useNow(live);
  const running = inst.status === "Running";
  // While an action runs, the buttons stay where they are, disabled, so the page keeps its shape.
  const elapsed = run ? now - run.startedAt : 0;
  const hungStop = busy === "stop" && elapsed > STOP_PATIENCE_MS;
  // After a failure, until the next action: the next steps that make sense.
  const failed = !live && run?.ok === false ? run.action : null;
  const tryAgain = !running && (failed === "start" || failed === "restart");
  const editYaml = tryAgain || failed === "saveAndRestart" || failed === "saveAndStart" || failed === "edit" || failed === "saveYaml";
  const forceStop = hungStop || (running && (failed === "stop" || failed === "forceStop"));
  const stop = () => act(() => api.stop(inst.name, true));

  return (
    <>
      <Header>
        <div className="flex items-center gap-3">
          <Title>{inst.name}</Title>
          {busy ? (
            <span className="inline-flex items-center gap-[6px] text-[12.5px] text-busy" aria-live="polite">
              <Spinner />
              {busyLabel(busy)} {run && seconds(elapsed)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-[6px] text-[12.5px] text-ink-3">
              <StatusDot status={inst.status} busy={false} />
              {inst.status}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-[6px]">
          {editYaml && (
            <Button icon={<FileCode size={14} />} onClick={() => startEditing(inst.name, "yaml")}>
              Edit YAML
            </Button>
          )}
          {running ? (
            <>
              <Button variant="primary" icon={<SquareTerminal size={15} />} disabled={live} onClick={() => act(() => api.openShell(inst.name))}>
                Open shell
              </Button>
              {hungStop ? null : (
                <Button icon={<Square size={12} fill="currentColor" />} disabled={live} onClick={() => act(() => api.stop(inst.name))}>
                  Stop
                </Button>
              )}
              {forceStop && (
                <Button variant="danger" icon={<Square size={12} fill="currentColor" />} onClick={stop}>
                  Force stop
                </Button>
              )}
              <Button icon={<RotateCw size={14} />} disabled={live} onClick={() => act(() => api.restart(inst.name))}>
                Restart
              </Button>
            </>
          ) : (
            <>
              <Button variant="primary" icon={<Play size={13} fill="currentColor" />} disabled={live} onClick={() => act(() => api.start(inst.name))}>
                {tryAgain ? "Try again" : "Start"}
              </Button>
              {/* A hung stop can outlast the Running status; the way out stays. */}
              {hungStop && (
                <Button variant="danger" icon={<Square size={12} fill="currentColor" />} onClick={stop}>
                  Force stop
                </Button>
              )}
            </>
          )}
          <Button icon={<Pencil size={14} />} disabled={live} onClick={() => startEditing(inst.name, "form")}>
            Edit
          </Button>
          <Button
            variant="danger"
            aria-label="Delete instance"
            title={inst.protected ? "Protected" : "Delete instance"}
            icon={<Trash2 size={15} />}
            disabled={live}
            onClick={() => openDialog({ kind: "delete", name: inst.name })}
          />
        </div>
      </Header>
      <div className="flex min-h-0 flex-auto flex-col">
        <div className="grid min-h-0 flex-auto grid-cols-[repeat(auto-fit,minmax(min(340px,100%),1fr))] content-start gap-[22px] overflow-y-auto bg-canvas px-6 py-[22px]">
          <div className="flex flex-col gap-[22px]">
            <Section title="General">
              <Card>
                <Row label="Directory" value={tildify(inst.dir, home)} />
                <Row label="VM type" value={inst.vmType} />
                <Row label="Architecture" value={inst.arch} />
                {inst.image && <Row label="Image" value={inst.image} />}
                <Row label="SSH" value={inst.ssh || "—"} />
                {inst.protected && <Row label="Protected" value="Yes, can't be deleted" mono={false} />}
              </Card>
            </Section>
            <Section title="Mounts">
              <Card>
                {inst.mounts.length === 0 && <Row label={<span className="text-ink-4">No mounts</span>} value="" />}
                {inst.mounts.map((m) => (
                  <Row
                    key={m.location}
                    label={<span className="selectable font-mono text-[12.5px]">{tildify(m.location, home)}</span>}
                    value={<span className={m.writable ? "font-medium text-ink" : "text-ink-4"}>{m.writable ? "Writable" : "Read-only"}</span>}
                    mono={false}
                  />
                ))}
              </Card>
            </Section>
          </div>
          <div className="flex flex-col gap-[22px]">
            <Section title="Resources">
              <Card>
                <Row label="CPUs" value={inst.cpus} />
                <Row label="Memory" value={inst.memoryLabel} />
                <Row label="Disk" value={inst.diskLabel} />
              </Card>
            </Section>
            <Section title="Port forwards">
              <Card>
                {inst.portForwards.map((p) => (
                  <Row key={p.guest + p.host} label={<span className="font-mono text-[12.5px]">{p.guest}</span>} value={`→ ${p.host}`} />
                ))}
                {/* A sentence, not a label and value: it wraps in a narrow column.
                    The rows are only the config's rules; Lima forwards the
                    ports the guest opens at runtime, and those are not listed. */}
                <p className="m-0 flex min-h-[38px] items-center px-[14px] py-2 text-ink-4">
                  {inst.portForwards.length === 0
                    ? "Ports opened in the guest are forwarded to localhost automatically."
                    : "The rules above come from the instance's config. Other ports opened in the guest are forwarded to localhost automatically."}
                </p>
              </Card>
            </Section>
          </div>
        </div>
        <OutputPanel name={inst.name} />
      </div>
    </>
  );
}
