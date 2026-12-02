import { Pencil, Play, RotateCw, Square, SquareTerminal, Trash2 } from "lucide-react";
import { tildify } from "@/lib/format";
import { api } from "@/lib/api";
import { act, openDialog, startEditing, useApp } from "@/lib/store";
import type { Instance } from "@/lib/types";
import { Header, Title } from "./Header";
import { Button, Card, Row, Section, StatusDot } from "./ui";

export function Detail({ inst }: { inst: Instance }) {
  const home = useApp((s) => s.info?.home);
  const running = inst.status === "Running";
  return (
    <>
      <Header>
        <div className="flex items-center gap-3">
          <Title>{inst.name}</Title>
          <span className="inline-flex items-center gap-[6px] text-[12.5px] text-ink-3">
            <StatusDot status={inst.status} busy={false} />
            {inst.status}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-[6px]">
          {running ? (
            <>
              <Button variant="primary" icon={<SquareTerminal size={15} />} onClick={() => act(() => api.openShell(inst.name))}>
                Open shell
              </Button>
              <Button icon={<Square size={12} fill="currentColor" />} onClick={() => act(() => api.stop(inst.name))}>
                Stop
              </Button>
              <Button icon={<RotateCw size={14} />} onClick={() => act(() => api.restart(inst.name))}>
                Restart
              </Button>
            </>
          ) : (
            <Button variant="primary" icon={<Play size={13} fill="currentColor" />} onClick={() => act(() => api.start(inst.name))}>
              Start
            </Button>
          )}
          <Button icon={<Pencil size={14} />} onClick={() => startEditing(inst.name, "form")}>
            Edit
          </Button>
          <Button
            variant="danger"
            aria-label="Delete instance"
            title={inst.protected ? "Protected" : "Delete instance"}
            icon={<Trash2 size={15} />}
            onClick={() => openDialog({ kind: "delete", name: inst.name })}
          />
        </div>
      </Header>
      <div className="grid flex-auto grid-cols-[repeat(auto-fit,minmax(min(340px,100%),1fr))] content-start gap-[22px] overflow-y-auto bg-canvas px-6 py-[22px]">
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
              {inst.portForwards.length === 0 && (
                <Row label={<span className="text-ink-4">Guest ports are forwarded to localhost automatically</span>} value="" />
              )}
              {inst.portForwards.map((p) => (
                <Row key={p.guest + p.host} label={<span className="font-mono text-[12.5px]">{p.guest}</span>} value={`→ ${p.host}`} />
              ))}
            </Card>
          </Section>
        </div>
      </div>
    </>
  );
}
