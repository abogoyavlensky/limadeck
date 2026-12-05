// The zoom shortcuts: Cmd (macOS) or Ctrl (Linux) with =, +, - or 0. On macOS
// in the app, the View menu owns Cmd+=, Cmd+- and Cmd+0 (its accelerators);
// the page only handles Cmd++ (Shift+=), which a menu item can't also carry.
import type { ZoomDirection } from "./types";

export type ZoomKey = { direction: ZoomDirection; menu: boolean } | null;

const directions: Record<string, ZoomDirection> = { "=": "in", "+": "in", "-": "out", "0": "reset" };

/** What a keydown means for zoom, or null. `menu` means the native menu acts on it. */
export function zoomKey(
  e: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey">,
  mac: boolean,
  nativeMenu: boolean,
): ZoomKey {
  const direction = directions[e.key];
  if (!direction || e.altKey) return null;
  if (mac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey) return null;
  return { direction, menu: mac && nativeMenu && e.key !== "+" };
}
