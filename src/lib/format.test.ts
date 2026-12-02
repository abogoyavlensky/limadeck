import { describe, expect, it } from "vitest";
import { busyLabel, seconds, statusText, tildify, yamlErrorPosition } from "./format";

describe("format", () => {
  it("shortens paths under home", () => {
    expect(tildify("/Users/me", "/Users/me")).toBe("~");
    expect(tildify("/Users/me/code/x", "/Users/me")).toBe("~/code/x");
    expect(tildify("/Users/meow", "/Users/me")).toBe("/Users/meow");
    expect(tildify("/tmp/lima", "/Users/me")).toBe("/tmp/lima");
  });

  it("labels busy instances", () => {
    expect(busyLabel("start")).toBe("Starting…");
    expect(busyLabel("saveAndRestart")).toBe("Restarting…");
    expect(statusText("Stopped", "start")).toBe("Starting…");
    expect(statusText("Stopped", undefined)).toBe("Stopped");
  });

  it("formats elapsed time", () => {
    expect(seconds(11_400)).toBe("11 s");
    expect(seconds(75_000)).toBe("1 min 15 s");
  });

  it("finds the position in Lima YAML errors", () => {
    expect(yamlErrorPosition("failed to unmarshal YAML (lima.yaml): [1:9] sequence end")).toEqual({ line: 1, column: 9 });
    expect(yamlErrorPosition("nothing")).toBeNull();
  });
});
