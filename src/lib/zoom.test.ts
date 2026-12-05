import { describe, expect, it } from "vitest";
import { zoomKey } from "./zoom";

const key = (k: string, mods: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean }> = {}) => ({
  key: k,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  ...mods,
});

describe("zoomKey", () => {
  it("reads Ctrl shortcuts on Linux", () => {
    expect(zoomKey(key("=", { ctrlKey: true }), false, false)).toEqual({ direction: "in", menu: false });
    expect(zoomKey(key("+", { ctrlKey: true }), false, false)).toEqual({ direction: "in", menu: false });
    expect(zoomKey(key("-", { ctrlKey: true }), false, false)).toEqual({ direction: "out", menu: false });
    expect(zoomKey(key("0", { ctrlKey: true }), false, false)).toEqual({ direction: "reset", menu: false });
  });

  it("ignores other keys and modifiers", () => {
    expect(zoomKey(key("="), false, false)).toBeNull();
    expect(zoomKey(key("a", { ctrlKey: true }), false, false)).toBeNull();
    expect(zoomKey(key("=", { ctrlKey: true, altKey: true }), false, false)).toBeNull();
    expect(zoomKey(key("=", { metaKey: true }), false, false)).toBeNull();
    expect(zoomKey(key("=", { ctrlKey: true }), true, true)).toBeNull();
  });

  it("leaves Cmd+=, Cmd+- and Cmd+0 to the macOS menu, but not Cmd++", () => {
    expect(zoomKey(key("=", { metaKey: true }), true, true)).toEqual({ direction: "in", menu: true });
    expect(zoomKey(key("0", { metaKey: true }), true, true)).toEqual({ direction: "reset", menu: true });
    expect(zoomKey(key("+", { metaKey: true }), true, true)).toEqual({ direction: "in", menu: false });
  });

  it("handles every Cmd shortcut itself without a native menu (the browser)", () => {
    expect(zoomKey(key("-", { metaKey: true }), true, false)).toEqual({ direction: "out", menu: false });
  });
});
