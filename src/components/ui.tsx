// Small building blocks in Design C's style.
import { Dialog as D } from "radix-ui";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";
import { cn } from "cn";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost";
  icon?: ReactNode;
};

export function Button({ variant = "secondary", icon, className, children, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      className={cn(
        "inline-flex h-[30px] shrink-0 items-center justify-center gap-[7px] rounded-[7px] border px-[11px] text-[12.5px] whitespace-nowrap transition-colors disabled:opacity-50",
        variant === "primary" &&
          "border-primary-edge bg-primary font-semibold text-white shadow-[0_1px_1px_rgba(0,0,0,0.08)] enabled:hover:brightness-110",
        variant === "secondary" &&
          "border-control bg-surface font-medium text-ink shadow-[0_1px_1px_rgba(0,0,0,0.04)] enabled:hover:bg-canvas",
        variant === "danger" && "border-control bg-surface font-medium text-bad-ink enabled:hover:bg-warn-bg",
        variant === "ghost" && "border-transparent bg-transparent font-medium text-ink-3 enabled:hover:bg-selected",
        !children && "w-[30px] px-0",
        className,
      )}
    >
      {icon}
      {children && <span>{children}</span>}
    </button>
  );
}

export function TextInput({ className, invalid, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input
      autoCorrect="off"
      autoCapitalize="off"
      spellCheck={false}
      {...rest}
      aria-invalid={invalid || undefined}
      className={cn(
        "h-[30px] min-w-0 rounded-[6px] border border-field bg-surface px-[9px] text-[13px] text-ink outline-none focus:border-primary focus:shadow-[0_0_0_2px_rgba(46,111,30,0.15)]",
        invalid && "border-bad focus:border-bad",
        className,
      )}
    />
  );
}

export function NumberInput({
  value,
  onChange,
  step = 1,
  min = 0,
  changed,
  invalid,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  changed?: boolean;
  invalid?: boolean;
  label: string;
}) {
  return (
    <TextInput
      type="number"
      aria-label={label}
      value={Number.isFinite(value) ? value : ""}
      step={step}
      min={min}
      invalid={invalid}
      onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))}
      className={cn("w-[96px]", changed && !invalid && "border-[1.5px] border-primary")}
    />
  );
}

export function Checkbox({ checked, onChange, children, label }: { checked: boolean; onChange: (v: boolean) => void; children?: ReactNode; label?: string }) {
  return (
    <label className="inline-flex items-center gap-[6px] text-[12.5px] text-ink-3">
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-[14px] accent-[var(--color-primary)]"
      />
      {children}
    </label>
  );
}

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between px-1">
        <h2 className="m-0 text-[12px] font-semibold text-ink-4">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex flex-col rounded-[10px] border border-line bg-surface", className)}>{children}</div>;
}

export function Row({ label, value, mono = true, className }: { label: ReactNode; value: ReactNode; mono?: boolean; className?: string }) {
  return (
    <div className={cn("flex min-h-[38px] items-center justify-between gap-3 border-b border-line-soft px-[14px] last:border-b-0", className)}>
      <span className="shrink-0">{label}</span>
      <span className={cn("selectable min-w-0 truncate text-right text-ink-3", mono && "font-mono text-[12.5px]")}>{value}</span>
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-[13px] rounded-full border-2 border-busy-soft border-t-busy", className)}
      style={{ animation: "spin 0.8s linear infinite" }}
    />
  );
}

export function Modal({
  open,
  onOpenChange,
  title,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/25 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <D.Content
          aria-describedby={undefined}
          className={cn(
            "fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100vh-40px)] max-w-[calc(100vw-40px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[12px] border border-line bg-surface shadow-[0_20px_60px_rgba(0,0,0,0.25)] outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
            className,
          )}
        >
          <D.Title className="sr-only">{title}</D.Title>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function StatusDot({ status, busy }: { status: string | undefined; busy: boolean }) {
  if (busy)
    return <span aria-hidden className="size-2 flex-none rounded-full border-2 border-busy box-border" />;
  if (status === "Running") return <span aria-hidden className="size-2 flex-none rounded-full bg-ok" />;
  if (status === "Broken") return <span aria-hidden className="size-2 flex-none rounded-[2px] bg-bad" />;
  return <span aria-hidden className="box-border size-2 flex-none rounded-full border-2 border-idle" />;
}
