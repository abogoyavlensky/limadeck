import type { ReactNode } from "react";
import { cn } from "cn";

/** The strip across the top of the main area; it also drags the window. */
export function Header({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <header
      data-tauri-drag-region
      className={cn(
        "flex min-h-[52px] flex-none flex-wrap items-center justify-between gap-x-4 gap-y-[10px] border-b border-line px-5 py-[10px]",
        className,
      )}
    >
      {children}
    </header>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return (
    <h1 data-tauri-drag-region className="m-0 text-[15px] font-semibold tracking-[-0.01em]">
      {children}
    </h1>
  );
}
