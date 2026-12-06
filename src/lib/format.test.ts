import { describe, expect, it } from "vitest";
import { ago, busyLabel, doneLabel, failedTitle, seconds, statusText, tildify, yamlErrorPosition } from "./format";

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

  it("labels finished and failed actions", () => {
    expect(doneLabel("start")).toBe("Started");
    expect(doneLabel("saveAndRestart")).toBe("Restarted");
    expect(doneLabel("saveYaml")).toBe("Saved");
    expect(doneLabel("forceStop")).toBe("Stopped");
    expect(doneLabel("create")).toBe("Created");
    expect(doneLabel("delete")).toBe("Deleted");
    expect(failedTitle("start")).toBe("The VM did not start");
    expect(failedTitle("edit")).toBe("The changes were not saved");
    expect(busyLabel("saveAndStart")).toBe("Starting…");
    expect(doneLabel("saveAndStart")).toBe("Started");
    expect(failedTitle("saveAndStart")).toBe("The save and start did not finish");
  });

  it("says how long ago something finished", () => {
    expect(ago(3_000)).toBe("just now");
    expect(ago(42_000)).toBe("42 s ago");
    expect(ago(185_000)).toBe("3 min ago");
    expect(ago(2 * 3_600_000 + 60_000)).toBe("2 h ago");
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
