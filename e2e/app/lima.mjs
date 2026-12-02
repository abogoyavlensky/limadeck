// Runs limactl against the test LIMA_HOME, as a user would in a terminal.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

export function limactl(...args) {
  return execFileSync("limactl", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 600_000 });
}

export function status(name) {
  const out = limactl("list", "--format", "{{.Name}} {{.Status}}");
  const line = out.split("\n").find((l) => l.split(" ")[0] === name);
  return line ? line.split(" ")[1] || "" : null;
}

export function yamlPath(name) {
  return `${process.env.LIMA_HOME}/${name}/lima.yaml`;
}

export const readYaml = (name) => readFileSync(yamlPath(name), "utf8");
export const writeYaml = (name, text) => writeFileSync(yamlPath(name), text);

export function cleanup(...names) {
  for (const n of names) {
    try {
      limactl("delete", "--force", n);
    } catch {
      /* not there */
    }
  }
}
