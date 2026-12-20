import { FolderOpen, Plus, X } from "lucide-react";
import { useRef } from "react";
import { inTauri } from "@/lib/api";
import type { FieldError, MountField } from "@/lib/types";
import { Button, Checkbox, TextInput } from "./ui";

async function pickFolder(): Promise<string | null> {
  if (!inTauri) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const picked = await open({ directory: true, multiple: false, title: "Choose a folder to mount" });
  return typeof picked === "string" ? picked : null;
}

export function MountsEditor({
  mounts,
  onChange,
  errors,
  display,
}: {
  mounts: MountField[];
  onChange: (m: MountField[]) => void;
  errors: FieldError[];
  /** A picked folder the way the user knows it (`~/...`). */
  display: (path: string) => string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const update = (i: number, patch: Partial<MountField>) => onChange(mounts.map((m, j) => (j === i ? { ...m, ...patch } : m)));

  const add = async () => {
    const folder = await pickFolder();
    if (inTauri && folder === null) return;
    onChange([...mounts, { location: folder ? display(folder) : "", writable: false }]);
    if (!folder) {
      requestAnimationFrame(() => listRef.current?.querySelectorAll<HTMLInputElement>("input[type=text]").item(mounts.length)?.focus());
    }
  };

  return (
    <div ref={listRef} className="flex flex-col rounded-[10px] border border-line bg-surface">
      {mounts.length === 0 && <div className="px-[14px] py-[10px] text-ink-4">No host folders are mounted.</div>}
      {mounts.map((m, i) => {
        const error = errors.find((e) => e.field === `mounts.${i}`);
        return (
          <div key={i} className="flex flex-col gap-1 border-b border-line-soft px-[10px] py-2 last:border-b-0">
            <div className="flex items-center gap-2">
              <TextInput
                type="text"
                aria-label={`Mount path ${i + 1}`}
                value={m.location}
                invalid={Boolean(error)}
                onChange={(e) => update(i, { location: e.target.value })}
                className="flex-auto font-mono text-[12.5px]"
                placeholder="~/code/project"
              />
              {inTauri && (
                <Button
                  aria-label={`Choose folder for mount ${i + 1}`}
                  variant="ghost"
                  icon={<FolderOpen size={15} />}
                  onClick={async () => {
                    const f = await pickFolder();
                    if (f) update(i, { location: display(f) });
                  }}
                />
              )}
              <Checkbox checked={m.writable} onChange={(w) => update(i, { writable: w })} label={`Mount ${i + 1} writable`}>
                Writable
              </Checkbox>
              <Button
                aria-label={`Remove mount ${i + 1}`}
                variant="ghost"
                icon={<X size={15} />}
                onClick={() => onChange(mounts.filter((_, j) => j !== i))}
              />
            </div>
            {error && <div className="pl-1 text-[12px] text-bad-ink">{error.message}</div>}
          </div>
        );
      })}
      <div className="px-[10px] py-2">
        <Button variant="ghost" icon={<Plus size={15} />} onClick={add} className="text-primary">
          Add mount
        </Button>
      </div>
    </div>
  );
}
