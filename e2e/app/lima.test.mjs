// The roadmap's "done when" scenarios against the real app and real Lima.
// Ordered: later steps use the VM earlier steps create. Boots take about a
// minute each under QEMU/KVM.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { By, Key, answerFileDialog, anyButton, button, click, fill, label, launch, row, text, textOf, waitFor, waitGone, waitTerminal, waitText } from "./driver.mjs";
import { cleanup, limactl, readYaml, status, writeYaml } from "./lima.mjs";

const BOOT = 240_000;
const UI = "e2e-ui";
const CLI = "e2e-cli";
const TWO = "e2e-two";
const FILE = "e2e-file";
let files;
let driver;

/** Screenshots of the real app, when E2E_SHOTS names a directory. */
async function shoot(name) {
  if (!process.env.E2E_SHOTS) return;
  mkdirSync(process.env.E2E_SHOTS, { recursive: true });
  writeFileSync(`${process.env.E2E_SHOTS}/${name}.png`, await driver.takeScreenshot(), "base64");
}

const output = By.xpath("//*[@role='log' and @aria-label='Output']");
const general = text("General", "h2");

/**
 * Waits for a save to land: its change in lima.yaml, then the instance no
 * longer "Saving…". The details stay on screen during a save (its output goes
 * to the panel below them), so they can't signal that it is done.
 */
async function saved(name, re, timeout = 30_000) {
  await driver.wait(() => {
    try {
      return re.test(readYaml(name));
    } catch {
      return false;
    }
  }, timeout, `lima.yaml of ${name} to match ${re}`);
  await waitText(driver, row(name), /^(?![\s\S]*Saving…)/, timeout);
}

before(async () => {
  cleanup(UI, CLI, TWO, FILE);
  files = mkdtempSync(join(tmpdir(), "limadeck-e2e-"));
  driver = await launch();
});

after(async () => {
  await driver?.quit();
  cleanup(UI, CLI, TWO, FILE);
  rmSync(files, { recursive: true, force: true });
});

test("phase 0: finds Lima and starts with no instances", async () => {
  await waitFor(driver, text("No VMs yet", "h1"), 30_000);
  await waitFor(driver, text("limactl 2.", "span"));
});

test("zoom: Ctrl shortcuts zoom the real webview and Ctrl+0 returns to 125%", async () => {
  const zoomKey = (k) => driver.actions().keyDown(Key.CONTROL).sendKeys(k).keyUp(Key.CONTROL).perform();
  const level = () => driver.executeScript('return document.documentElement.style.getPropertyValue("--zoom")');
  const cssWidth = () => driver.executeScript("return window.innerWidth");
  await zoomKey("0");
  await driver.wait(async () => (await level()) === "1.25", 5_000, "zoom 1.25 after Ctrl+0");
  const w125 = await cssWidth();
  await zoomKey("=");
  await driver.wait(async () => (await level()) === "1.5", 5_000, "zoom 1.5 after Ctrl+=");
  // The webview itself zooms: the page has fewer CSS px across.
  await driver.wait(async () => Math.abs((await cssWidth()) - (w125 * 1.25) / 1.5) <= 2, 5_000, "a narrower page at 150%");
  await zoomKey("0");
  await driver.wait(async () => (await cssWidth()) === w125, 5_000, "the width back at 125%");
  // Back to 100% for the rest: WebDriver's clicks ignore the zoom (see run.sh).
  await zoomKey("-");
  await zoomKey("-");
  await driver.wait(async () => (await level()) === "1", 5_000, "zoom 1 for the tests that click");
});

test("phase 0: an instance created and deleted in a terminal shows up live", async () => {
  limactl("create", "--tty=false", `--name=${CLI}`, "--cpus=1", "--memory=1", "--disk=3", "--mount-none", "template:alpine");
  const t0 = Date.now();
  await waitFor(driver, row(CLI), 5_000, "the CLI-created instance in the sidebar");
  console.log(`  appeared ${Date.now() - t0} ms after limactl create returned`);
  await waitText(driver, row(CLI), /Stopped/);
  await click(driver, row(CLI));
  await waitFor(driver, general);
  await waitText(driver, By.xpath("//main"), /qemu/);
  limactl("delete", "--force", CLI);
  const t1 = Date.now();
  await waitGone(driver, row(CLI), 5_000);
  console.log(`  disappeared ${Date.now() - t1} ms after limactl delete returned`);
});

test("a VM from the user's own YAML file is the one the file describes, plus what they changed", async () => {
  const file = join(files, `${FILE}.yaml`);
  // Lima reads 3GB as 3 GiB, and its alpine template mounts the home folder.
  writeFileSync(
    file,
    `base: template:alpine\ncpus: 1\nmemory: 768MiB\ndisk: 3GB\nmounts:\n- location: ${files}\n  writable: true\n  mountPoint: /src\nportForwards:\n- guestPort: 3000\n  hostPort: 13000\n`,
  );
  const broken = join(files, "broken.yaml");
  writeFileSync(broken, "base: template:alpine\ncpus: [\n");

  await click(driver, button("New VM"));
  await answerFileDialog(driver, broken);
  await click(driver, button("Use a YAML file…"));
  await waitText(driver, By.xpath("//*[@role='alert']"), /Lima can't load broken\.yaml[\s\S]*(yaml|YAML)/, 15_000);
  assert.equal((await driver.findElements(button("Create VM"))).length, 0, "Create VM is disabled");
  await shoot("create-broken-file");

  await answerFileDialog(driver, file);
  await click(driver, button("Use a YAML file…"));
  const value = async (l) => (await waitFor(driver, label(l), 15_000)).getAttribute("value");
  assert.equal(await value("CPUs"), "1");
  assert.equal(await value("Memory (GiB)"), "0.8");
  assert.equal(await value("Disk (GiB)"), "3");
  assert.equal(await value("Mount path 1"), files);
  assert.equal(await value("Mount path 2"), "~");
  await waitFor(driver, By.xpath(`//input[@aria-label='Name' and @value='${FILE}']`));
  await shoot("create-file");
  await fill(driver, label("CPUs"), 2);
  await click(driver, By.xpath("//label[normalize-space(.)='Start after creating']/input"));
  await click(driver, button("Create VM"));
  await waitGone(driver, By.xpath("//*[@role='dialog']"));
  await waitText(driver, row(FILE), /Stopped/, 120_000);

  const { config } = JSON.parse(limactl("list", "--json", FILE));
  assert.equal(config.cpus, 2, "the changed field wins");
  assert.equal(config.memory, "768MiB", "an unchanged size is not even rounded");
  assert.equal(config.disk, "3GB");
  assert.deepEqual(
    config.mounts.map((m) => [m.location, m.mountPoint, m.writable]),
    [
      [files, "/src", true],
      [process.env.HOME, process.env.HOME, false],
    ],
  );
  assert.ok(config.portForwards.some((p) => p.guestPort === 3000 && p.hostPort === 13000), "the file's port forward");
  limactl("delete", "--force", FILE);
  await waitGone(driver, row(FILE), 10_000);
});

test("phase 2: create a VM from a template in the app, started after creating", async () => {
  await click(driver, button("New VM"));
  const dialog = By.xpath("//*[@role='dialog']");
  await waitFor(driver, dialog);
  await click(driver, By.xpath("//nav[@aria-label='Templates']//button[normalize-space(.)='alpine']"));
  await waitFor(driver, By.xpath("//input[@aria-label='Name' and @value='alpine']"));
  await fill(driver, label("Name"), "bad name");
  await waitFor(driver, text("Use letters, digits"));
  await fill(driver, label("Name"), UI);
  await fill(driver, label("CPUs"), 1);
  await fill(driver, label("Memory (GiB)"), 1);
  await fill(driver, label("Disk (GiB)"), 3);
  // A new VM mounts nothing by default.
  await waitFor(driver, text("No host folders are mounted."));
  await click(driver, button("Create VM"));
  await waitGone(driver, dialog);
  await waitText(driver, row(UI), /Creating…/, 10_000);
  await waitText(driver, output, /Run `limactl start e2e-ui`|limactl start/, 120_000);
  await waitText(driver, row(UI), /Running/, BOOT);
  await waitFor(driver, general, 10_000);
  assert.equal(status(UI), "Running");
});

test("phase 1: stop streams output and locks the instance", async () => {
  await click(driver, row(UI));
  await click(driver, button("Stop"));
  await waitText(driver, row(UI), /Stopping…/, 5_000);
  await waitFor(driver, text("Actions are paused until the stop finishes"));
  await waitText(driver, row(UI), /Stopped/, 120_000);
  assert.equal(status(UI), "Stopped");
});

test("phase 2: the edit form applies changes to a stopped VM", async () => {
  await click(driver, button("Edit"));
  await waitFor(driver, text("Nothing has changed yet."));
  await fill(driver, label("CPUs"), 2);
  await waitFor(driver, text("--set '.cpus = 2'"));
  await fill(driver, label("Disk (GiB)"), 2);
  await waitFor(driver, text("Lima can grow a disk but not shrink it"));
  await fill(driver, label("Disk (GiB)"), 3);
  // Only save: "Start after saving" is on by default for a stopped VM.
  await click(driver, label("Start after saving"));
  await click(driver, button("Save"));
  await saved(UI, /^cpus: 2$/m);
  await waitText(driver, By.xpath("//main"), /CPUs\s*2/, 10_000);
});

test("phase 2: the YAML editor refuses invalid YAML and saves valid YAML", async () => {
  await click(driver, button("Edit"));
  await click(driver, button("YAML"));
  const editor = await waitFor(driver, By.css(".cm-content"));
  await waitFor(driver, text("limactl validate: OK"), 15_000);
  // Only save, without the start that is on by default for a stopped VM.
  await click(driver, label("Start after saving"));
  await editor.click();
  await driver.actions().keyDown(Key.CONTROL).sendKeys(Key.END).keyUp(Key.CONTROL).perform();
  // A key the instance doesn't have yet: Lima rejects duplicate keys before
  // it gets to syntax, so appending an existing key would test the wrong error.
  await driver.actions().sendKeys(Key.ENTER, "env: [").perform();
  await waitFor(driver, text("sequence end token"), 15_000, "the validation error");
  const save = await driver.findElement(anyButton("Save"));
  assert.equal(await save.isEnabled(), false);
  assert.doesNotMatch(readYaml(UI), /^env:/m, "invalid YAML is never written");
  // Turn the broken line into a valid setting.
  await driver.actions().sendKeys(Key.BACK_SPACE, '{E2E_FLAG: "1"}').perform();
  await waitFor(driver, text("limactl validate: OK"), 15_000);
  await click(driver, button("Save"));
  await saved(UI, /^env: \{E2E_FLAG: "1"\}\s*$/m);
});

test("phase 1: a stopped VM saved with Save and start boots with the change", async () => {
  await click(driver, button("Edit"));
  await fill(driver, label("CPUs"), 1);
  await click(driver, button("Save and start"));
  await waitText(driver, row(UI), /Starting…/, 5_000);
  await waitText(driver, row(UI), /Running/, BOOT);
  await waitText(driver, By.xpath("//main"), /CPUs\s*1/, 10_000);
  assert.match(readYaml(UI), /^cpus: 1$/m);
});

test("phase 1: a running VM saved from the form restarts with the change", async () => {
  await click(driver, button("Edit"));
  await fill(driver, label("CPUs"), 2);
  await waitFor(driver, text("e2e-ui is running. Saving stops it"));
  await click(driver, button("Save and restart"));
  await waitText(driver, row(UI), /Restarting…/, 5_000);
  await waitText(driver, row(UI), /Running/, BOOT);
  await waitText(driver, By.xpath("//main"), /CPUs\s*2/, 10_000);
  assert.match(readYaml(UI), /^cpus: 2$/m);
});

test("phase 1: restart from the header, while a second VM is edited meanwhile", async () => {
  limactl("create", "--tty=false", `--name=${TWO}`, "--cpus=1", "--memory=1", "--disk=3", "--mount-none", "template:alpine");
  await waitText(driver, row(TWO), /Stopped/, 5_000);
  await click(driver, row(UI));
  await click(driver, button("Restart"));
  await waitText(driver, row(UI), /Restarting…/, 5_000);
  // Two instances at once: the restart doesn't block the other VM.
  await click(driver, row(TWO));
  await click(driver, button("Edit"));
  await fill(driver, label("CPUs"), 2);
  await click(driver, label("Start after saving"));
  await click(driver, button("Save"));
  await saved(TWO, /^cpus: 2$/m);
  assert.match(await textOf(driver, await driver.findElement(row(UI))), /Restarting…/, "e2e-ui is still restarting");
  limactl("delete", "--force", TWO);
  await waitGone(driver, row(TWO), 5_000);
  await click(driver, row(UI));
  await waitText(driver, row(UI), /Running/, BOOT);
  assert.equal(status(UI), "Running");
});

test("built-in terminal: limactl shell in the window, exit, reconnect, and the VM stopping", async () => {
  await click(driver, row(UI));
  await click(driver, button("Open shell"));
  const term = By.xpath(`//*[@role='application' and @aria-label='Terminal for ${UI}']`);
  await waitFor(driver, term, 30_000, "the terminal");
  // A prompt from the guest's shell, then a command and its reply.
  await waitTerminal(driver, UI, /[$#]\s*$/, 60_000);
  await click(driver, term);
  await driver.actions().sendKeys("uname -s", Key.ENTER).perform();
  await waitTerminal(driver, UI, /uname -s\s*\n\s*Linux/, 20_000);
  await shoot("terminal");
  assert.ok(await driver.findElement(By.xpath(`//nav[@aria-label='Instances']//*[@aria-label='Shell session open']`)));
  // exit ends the session; it says so and offers Reconnect.
  await driver.actions().sendKeys("exit", Key.ENTER).perform();
  const ended = By.xpath("//section[@aria-label='Session ended']");
  await waitText(driver, ended, /The shell exited\./, 20_000);
  await click(driver, button("Reconnect"));
  await waitGone(driver, ended, 20_000);
  await waitTerminal(driver, UI, /uname -s[\s\S]*[$#]\s*$/, 60_000);
  // The VM stopping (here from a terminal) ends the session instead of hanging it.
  limactl("stop", UI);
  await waitText(driver, ended, /e2e-ui stopped\.|The connection to e2e-ui closed\./, 60_000);
  console.log(`  ended: ${(await textOf(driver, await driver.findElement(ended))).replace(/\s+/g, " ")}`);
  await shoot("terminal-ended");
  await waitText(driver, row(UI), /Stopped/, 60_000);
  await click(driver, button("Back to details"));
  await waitFor(driver, general, 10_000);
});

test("phase 1: a broken config shows as Broken with Lima's error, and the YAML editor fixes it", async () => {
  const good = readYaml(UI);
  writeYaml(UI, good + "env2: [\n");
  await waitText(driver, row(UI), /Broken/, 5_000);
  await waitFor(driver, text("Lima can't load this instance"));
  await waitFor(driver, text("sequence end token"));
  await click(driver, button("Edit YAML"));
  const editor = await waitFor(driver, By.css(".cm-content"));
  await waitFor(driver, text("sequence end token"), 15_000);
  await editor.click();
  await driver.actions().keyDown(Key.CONTROL).sendKeys(Key.END).keyUp(Key.CONTROL).perform();
  // Remove the trailing "env2: [" line.
  await driver.actions().keyDown(Key.SHIFT).sendKeys(Key.UP).keyUp(Key.SHIFT).sendKeys(Key.BACK_SPACE).perform();
  await waitFor(driver, text("limactl validate: OK"), 15_000);
  await click(driver, button("Save"));
  await waitText(driver, row(UI), /Stopped/, 30_000);
  assert.equal(readYaml(UI).trimEnd(), good.trimEnd());
});

test("phase 1: a start that fails explains why and keeps the output", async () => {
  const good = readYaml(UI);
  // Valid YAML that cannot boot: QEMU refuses the CPU type, so the host agent
  // dies right after it starts. (A missing firmware path isn't enough: Lima
  // falls back to the system firmware.)
  writeYaml(UI, good + "vmOpts:\n  qemu:\n    cpuType:\n      x86_64: no-such-cpu\n");
  await waitText(driver, row(UI), /Stopped/, 5_000);
  await click(driver, button("Start"));
  await waitFor(driver, text("The VM did not start"), BOOT);
  await waitFor(driver, button("Try again"));
  const err = await textOf(driver, await driver.findElement(By.xpath("//section[@aria-label='Error']")));
  console.log(`  failure shown: ${err.replace(/\s+/g, " ").slice(0, 200)}`);
  assert.match(err, /cpu `no-such-cpu` is not supported/, "the host agent's reason, not limactl's generic exit");
  await waitFor(driver, text("ha.stderr.log"));
  writeYaml(UI, good);
  // The failure is shown under the details, which never went away.
  await waitFor(driver, general, 10_000);
});

test("phase 2: delete needs the name typed, then the VM is gone", async () => {
  await click(driver, row(UI));
  await click(driver, button("Delete instance"));
  const del = By.xpath("//*[@role='dialog']//button[normalize-space(.)='Delete instance']");
  await waitFor(driver, del);
  assert.equal(await driver.findElement(del).isEnabled(), false);
  await fill(driver, By.xpath(`//*[@role='dialog']//input[@placeholder='${UI}']`), UI);
  await click(driver, del);
  await waitGone(driver, row(UI), 60_000);
  assert.equal(status(UI), null);
  await waitFor(driver, text("No VMs yet", "h1"), 10_000);
});
