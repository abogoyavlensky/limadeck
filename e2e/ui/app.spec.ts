// The UI against the fake backend (src/lib/fake.ts): every screen and
// interaction, including states real Lima rarely produces on demand.
import { expect, test, type Page } from "@playwright/test";

const row = (page: Page, name: string) => page.getByRole("navigation", { name: "Instances" }).getByRole("button", { name: new RegExp(`^${name} `) });
const btn = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const fake = (page: Page, js: string) => page.evaluate(js);

test.beforeEach(async ({ page }) => {
  await page.goto("/?step=60");
  await expect(row(page, "default")).toBeVisible();
});

test("lists instances and shows the selected one", async ({ page }) => {
  await expect(row(page, "default")).toContainText("Running");
  await expect(row(page, "fedora")).toContainText("Broken");
  await expect(page.getByRole("heading", { name: "default" })).toBeVisible();
  for (const s of ["General", "Mounts", "Resources", "Port forwards"]) await expect(page.getByRole("heading", { name: s })).toBeVisible();
  await expect(page.getByText("~/code/limadeck")).toBeVisible();
  await expect(page.getByText("→ 127.0.0.1:8080")).toBeVisible();
  await expect(page.getByText("limactl 2.3.0")).toBeVisible();
});

test("port forwards always say that guest ports are forwarded, with or without rules", async ({ page }) => {
  const card = () => page.getByRole("heading", { name: "Port forwards" }).locator("xpath=../..");
  // Rules from the config, then the sentence that they are not the whole story.
  await expect(card()).toContainText("→ 127.0.0.1:8080");
  await expect(card()).toContainText("The rules above come from the instance's config. Other ports opened in the guest are forwarded to localhost automatically.");
  await row(page, "docker").click();
  await expect(card()).toContainText("guest /run/user/501/docker.sock");
  await expect(card()).toContainText("Other ports opened in the guest are forwarded to localhost automatically.");
  await row(page, "ubuntu-lts").click();
  await expect(card()).toContainText("Ports opened in the guest are forwarded to localhost automatically.");
  await expect(card()).not.toContainText("rules above");
});

test("start streams output into the panel and the page stays", async ({ page }) => {
  await row(page, "ubuntu-lts").click();
  await fake(page, "__fake.hold()");
  await btn(page, "Start").click();
  await expect(row(page, "ubuntu-lts")).toContainText("Starting…");
  await expect(page.getByText("Actions are paused until the start finishes")).toBeVisible();
  await expect(page.getByRole("log", { name: "Output" })).toContainText("Using the existing instance");
  await expect(page.getByRole("heading", { name: "General" })).toBeVisible();
  await expect(btn(page, "Start")).toBeDisabled();
  // Other instances stay usable meanwhile.
  await row(page, "default").click();
  await expect(btn(page, "Stop")).toBeEnabled();
  await row(page, "ubuntu-lts").click();
  await expect(page.getByText("Actions are paused until the start finishes")).toBeVisible();
  await fake(page, "__fake.release()");
  await expect(row(page, "ubuntu-lts")).toContainText("Running", { timeout: 5000 });
  // Nothing moves when it ends: the output stays under the details.
  await expect(page.getByText(/^Started in \d+ s$/)).toBeVisible();
  await expect(page.getByRole("log", { name: "Output" })).toContainText("Using the existing instance");
  await expect(page.getByRole("heading", { name: "General" })).toBeVisible();
  await expect(btn(page, "Open shell")).toBeEnabled();
});

test("a failed start explains why and offers next steps", async ({ page }) => {
  await row(page, "flaky").click();
  await btn(page, "Start").click();
  await expect(page.getByText("The VM did not start")).toBeVisible();
  // The error names the host agent's cause, not limactl's generic "exiting"
  // (which stays in the output).
  await expect(page.getByRole("region", { name: "Error" })).toContainText("could not find firmware");
  await expect(page.getByRole("region", { name: "Error" })).not.toContainText("exiting");
  await expect(page.getByRole("log", { name: "Output" })).toContainText("exiting, status=");
  await expect(page.getByText("ha.stderr.log · last lines")).toBeVisible();
  await expect(page.getByText("FATA could not find firmware")).toBeVisible();
  await expect(btn(page, "Try again")).toBeVisible();
  await expect(btn(page, "Edit YAML")).toBeVisible();
  // The failure sits under the details, not in place of them.
  await expect(page.getByRole("heading", { name: "General" })).toBeVisible();
  await expect(row(page, "flaky")).toContainText("Stopped");
  await btn(page, "Hide output").click();
  await expect(page.getByRole("log", { name: "Output" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Show output" })).toContainText(/Last start · Start failed after \d+ s/);
  await page.getByRole("button", { name: "Show output" }).click();
  await expect(page.getByRole("log", { name: "Output" })).toContainText("exiting, status=");
});

test("a menu-bar stop updates quietly and leaves its output one click away", async ({ page }) => {
  await fake(page, `__fake.menuAction("default", "stop")`);
  await expect(row(page, "default")).toContainText("Stopped");
  await expect(page.getByRole("log", { name: "Output" })).toHaveCount(0);
  const strip = page.getByRole("button", { name: "Show output" });
  await expect(strip).toContainText("from the menu bar");
  await strip.click();
  await expect(page.getByRole("log", { name: "Output" })).toContainText("Sending SIGINT");
  // With the terminal shown, a menu-bar stop doesn't take over the pane.
  await btn(page, "Start").click();
  await expect(row(page, "default")).toContainText("Running");
  await btn(page, "Open shell").click();
  await expect.poll(() => termText(page, "default")).toContain("Welcome");
  await fake(page, `__fake.menuAction("default", "stop")`);
  await expect(page.getByRole("region", { name: "Session ended" })).toContainText("default stopped.");
  await btn(page, "Back to details").click();
  // Still expanded from the window start: menu-bar actions keep the panel as it was.
  await expect(page.getByRole("log", { name: "Output" })).toContainText("Sending SIGINT");
});

test("a stop that hangs offers Force stop in the header", async ({ page }) => {
  await page.clock.install();
  await page.goto("/?step=60");
  await expect(row(page, "default")).toBeVisible();
  await fake(page, "__fake.hold()");
  await btn(page, "Stop").click();
  await page.clock.runFor(2_000);
  await expect(row(page, "default")).toContainText("Stopping…");
  await expect(btn(page, "Force stop")).toHaveCount(0);
  await page.clock.runFor(11_000);
  await btn(page, "Force stop").click();
  await page.clock.runFor(2_000);
  await fake(page, "__fake.release()");
  await page.clock.runFor(2_000);
  await expect(row(page, "default")).toContainText("Stopped");
  await expect(page.getByRole("log", { name: "Output" })).toContainText("--force");
});

test("changes made outside the app show up live", async ({ page }) => {
  await fake(page, `__fake.externalStatus("ubuntu-lts", "Running")`);
  await expect(row(page, "ubuntu-lts")).toContainText("Running");
  await fake(page, `__fake.externalCreate("new-one")`);
  await expect(row(page, "new-one")).toContainText("Stopped");
});

test("the edit form shows the command and saves with a restart when running", async ({ page }) => {
  await btn(page, "Edit").click();
  await expect(page.getByText("Nothing has changed yet.")).toBeVisible();
  await expect(btn(page, "Save and restart")).toBeDisabled();
  await page.getByLabel("CPUs").fill("6");
  await expect(page.getByText("was 4").first()).toBeVisible();
  await expect(page.getByText(`--set '.cpus = 6'`)).toBeVisible();
  await page.getByLabel("Disk (GiB)").fill("50");
  await expect(page.getByText("Lima can grow a disk but not shrink it")).toBeVisible();
  await expect(btn(page, "Save and restart")).toBeDisabled();
  await page.getByLabel("Disk (GiB)").fill("120");
  await page.getByLabel("Mount path 2").fill("relative/path");
  await expect(page.getByText("Use an absolute path or one starting with ~.")).toBeVisible();
  await btn(page, "Remove mount 2").click();
  await fake(page, "__fake.hold()");
  await btn(page, "Save and restart").click();
  await expect(row(page, "default")).toContainText("Restarting…");
  await fake(page, "__fake.release()");
  await expect(page.getByRole("heading", { name: "General" })).toBeVisible({ timeout: 8000 });
  await expect(page.getByText(/^Restarted in \d+ s$/)).toBeVisible({ timeout: 8000 });
  await expect(page.getByText("120 GiB")).toBeVisible();
  await expect(page.getByText("~/code/limadeck")).toHaveCount(0);
});

test("the YAML editor validates before it saves", async ({ page }) => {
  await row(page, "ubuntu-lts").click();
  await btn(page, "Edit").click();
  await btn(page, "YAML").click();
  const editor = page.getByRole("textbox", { name: "lima.yaml" });
  await expect(editor).toContainText("cpus: 4");
  await expect(page.getByText("limactl validate: OK")).toBeVisible();
  // Saving only, without the start that is on by default for a stopped VM.
  await page.getByLabel("Start after saving").uncheck();
  await expect(btn(page, "Save")).toBeDisabled();
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("\nimages: [\n");
  await expect(page.getByText("sequence end token")).toBeVisible();
  await expect(btn(page, "Save")).toBeDisabled();
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("[]");
  await expect(page.getByText("limactl validate: OK")).toBeVisible();
  await btn(page, "Save").click();
  await expect(page.getByRole("heading", { name: "General" })).toBeVisible();
  await expect(page.getByText(/^Saved in \d+ s$/)).toBeVisible({ timeout: 8000 });
  await expect(row(page, "ubuntu-lts")).toContainText("Stopped");
});

test("editing a stopped VM starts it after saving unless unchecked; a running VM has no checkbox", async ({ page }) => {
  await row(page, "default").click();
  await btn(page, "Edit").click();
  await expect(page.getByLabel("Start after saving")).toHaveCount(0);
  await expect(btn(page, "Save and restart")).toBeVisible();
  await btn(page, "Cancel").click();

  await row(page, "ubuntu-lts").click();
  await btn(page, "Edit").click();
  const box = page.getByLabel("Start after saving");
  await expect(box).toBeChecked();
  await expect(page.getByText("Changes take effect at the next start.")).toHaveCount(0);
  await page.getByLabel("CPUs").fill("2");
  await expect(btn(page, "Save and start")).toBeEnabled();
  // Unchecked, it is a plain save; the choice survives a switch to YAML and back.
  await box.uncheck();
  await expect(btn(page, "Save")).toBeEnabled();
  await btn(page, "YAML").click();
  await expect(page.getByLabel("Start after saving")).not.toBeChecked();
  await btn(page, "Form").click();
  await expect(page.getByLabel("Start after saving")).not.toBeChecked();
  // Closing the editor forgets the choice: it opens checked again.
  await btn(page, "Cancel").click();
  await btn(page, "Edit").click();
  await expect(page.getByLabel("Start after saving")).toBeChecked();

  await page.getByLabel("CPUs").fill("2");
  await fake(page, "__fake.hold()");
  await btn(page, "Save and start").click();
  await expect(row(page, "ubuntu-lts")).toContainText("Starting…");
  await expect(page.getByRole("log", { name: "Output" })).toContainText("limactl start ubuntu-lts");
  await fake(page, "__fake.release()");
  await expect(page.getByText(/^Started in \d+ s$/)).toBeVisible({ timeout: 8000 });
  await expect(row(page, "ubuntu-lts")).toContainText("Running");
  await expect(page.getByRole("main")).toContainText(/CPUs\s*2/);
});

test("a broken instance shows Lima's error, its log, and the YAML way out", async ({ page }) => {
  await row(page, "fedora").click();
  await expect(page.getByText("Lima can't load this instance")).toBeVisible();
  await expect(page.getByRole("region", { name: "Error details" })).toContainText("must be an absolute path");
  await expect(page.getByRole("region", { name: "Host agent log" })).toContainText("hostagent socket created");
  await btn(page, "Edit YAML").click();
  await expect(page.getByRole("group", { name: "Editor mode" })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "lima.yaml" })).toBeVisible();
});

test("creating a VM: suggested name, checks, progress, then the new VM", async ({ page }) => {
  await page.getByRole("button", { name: "New VM" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Name")).toHaveValue("default-2");
  await dialog.getByRole("button", { name: "alpine" }).click();
  await expect(dialog.getByLabel("Name")).toHaveValue("alpine");
  await dialog.getByRole("button", { name: "Show all…" }).click();
  await expect(dialog.getByRole("button", { name: "k3s" })).toBeVisible();
  await dialog.getByLabel("Name").fill("default");
  await expect(dialog.getByText("An instance named default already exists.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Create VM" })).toBeDisabled();
  await dialog.getByLabel("Name").fill("bad name");
  await expect(dialog.getByText("Use letters, digits")).toBeVisible();
  await dialog.getByLabel("Name").fill("tiny");
  await dialog.getByLabel("CPUs").fill("2");
  // No host folder is mounted unless the user adds one.
  await expect(dialog.getByText("No host folders are mounted.")).toBeVisible();
  await expect(dialog.getByLabel("Mount path 1")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Create VM" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row(page, "tiny")).toContainText(/Creating…/);
  await expect(page.getByRole("log", { name: "Output" })).toContainText("Downloaded the image");
  await expect(page.getByRole("heading", { name: "General" })).toBeVisible({ timeout: 8000 });
  await expect(row(page, "tiny")).toContainText("Running");
  await expect(page.getByText("No mounts", { exact: true })).toBeVisible();
});

test.describe("creating from a YAML file", () => {
  const DEV = "/Users/me/code/app/dev.yaml";
  const BROKEN = "/Users/me/broken.yaml";

  const pick = async (page: Page, path: string | null) => {
    await fake(page, `__fake.pick(${JSON.stringify(path)})`);
    await page.getByRole("dialog").getByRole("button", { name: "Use a YAML file…" }).click();
  };
  /** The command the create ran, from its output. */
  const createAndReadCommand = async (page: Page) => {
    await page.getByRole("dialog").getByRole("button", { name: "Create VM" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    return expect(page.getByText(/^\$ limactl create/));
  };

  test.beforeEach(async ({ page }) => {
    await page.getByRole("button", { name: "New VM" }).click();
  });

  test("the form shows what the file asks for, and an untouched form changes nothing", async ({ page }) => {
    const dialog = page.getByRole("dialog");
    await pick(page, DEV);
    await expect(dialog.getByLabel("CPUs")).toHaveValue("2");
    await expect(dialog.getByLabel("Memory (GiB)")).toHaveValue("8");
    await expect(dialog.getByLabel("Disk (GiB)")).toHaveValue("40");
    await expect(dialog.getByLabel("Mount path 1")).toHaveValue("~/code/app");
    await expect(dialog.getByRole("checkbox", { name: "Mount 1 writable" })).toBeChecked();
    await expect(dialog.getByLabel("Mount path 2")).toHaveValue("~");
    await expect(dialog.getByLabel("Name")).toHaveValue("dev");
    await expect(dialog.getByText("Lima gets only what you change here.")).toBeVisible();
    await (await createAndReadCommand(page)).toHaveText(`$ limactl create --tty=false --name dev ${DEV}`);
  });

  test("only the changed fields are sent, and a typed name stays", async ({ page }) => {
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("mine");
    await pick(page, DEV);
    await dialog.getByLabel("CPUs").fill("6");
    await dialog.getByLabel("Mount path 2").fill("~/code/app");
    await expect(dialog.getByText("This folder is already mounted.")).toBeVisible();
    await dialog.getByRole("button", { name: "Remove mount 2" }).click();
    await expect(dialog.getByLabel("Name")).toHaveValue("mine");
    await (await createAndReadCommand(page)).toHaveText(
      `$ limactl create --tty=false --name mine --set '.cpus = 6 | .mounts = [{"location":"/Users/me/code/app","writable":true}]' ${DEV}`,
    );
  });

  test("values Lima accepts don't block the form until they are changed", async ({ page }) => {
    const dialog = page.getByRole("dialog");
    await pick(page, "/Users/me/tiny.yaml");
    await expect(dialog.getByLabel("Memory (GiB)")).toHaveValue("0.3");
    await expect(dialog.getByRole("button", { name: "Create VM" })).toBeEnabled();
    await dialog.getByLabel("Memory (GiB)").fill("0.4");
    await expect(dialog.getByText("At least 0.5 GiB.")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Create VM" })).toBeDisabled();
  });

  test("going back to a template restores the new-VM defaults", async ({ page }) => {
    const dialog = page.getByRole("dialog");
    await pick(page, DEV);
    await expect(dialog.getByLabel("CPUs")).toHaveValue("2");
    // Cancelling the file dialog changes nothing.
    await pick(page, null);
    await expect(dialog.getByLabel("CPUs")).toHaveValue("2");
    await dialog.getByRole("button", { name: "alpine" }).click();
    await expect(dialog.getByLabel("CPUs")).toHaveValue("4");
    await expect(dialog.getByText("No host folders are mounted.")).toBeVisible();
    await expect(dialog.getByText("Lima gets only what you change here.")).toHaveCount(0);
    // Between templates, edits stay.
    await dialog.getByLabel("CPUs").fill("3");
    await dialog.getByRole("button", { name: "debian" }).click();
    await expect(dialog.getByLabel("CPUs")).toHaveValue("3");
    await (await createAndReadCommand(page)).toHaveText(
      `$ limactl create --tty=false --name debian --set '.cpus = 3 | .memory = "4GiB" | .disk = "100GiB" | .mounts = []' template:debian`,
    );
  });

  test("a file Lima can't load shows Lima's message, and a good file recovers", async ({ page }) => {
    const dialog = page.getByRole("dialog");
    await pick(page, BROKEN);
    await expect(dialog.getByRole("alert")).toContainText("Lima can't load broken.yaml");
    await expect(dialog.getByRole("alert")).toContainText("sequence end token ']' not found");
    await expect(dialog.getByLabel("CPUs")).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Create VM" })).toBeDisabled();
    // A long name wraps, also in the smallest window at 175%.
    await page.setViewportSize({ width: 560, height: 354 });
    await pick(page, `/Users/me/${"long".repeat(30)}.yaml`);
    await expect(dialog.getByRole("alert")).toContainText("no such file or directory");
    expect(await dialog.evaluate((d) => [...d.querySelectorAll("*")].filter((e) => getComputedStyle(e).overflowX === "auto" && e.scrollWidth > e.clientWidth).length)).toBe(0);
    await pick(page, DEV);
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    await expect(dialog.getByLabel("CPUs")).toHaveValue("2");
    await expect(dialog.getByRole("button", { name: "Create VM" })).toBeEnabled();
  });

  test("while Lima reads a file the form waits, and a late answer is ignored", async ({ page }) => {
    const dialog = page.getByRole("dialog");
    const create = dialog.getByRole("button", { name: "Create VM" });
    await fake(page, "__fake.holdReads(true)");
    await pick(page, DEV);
    await expect(dialog.getByRole("status")).toHaveText("Reading dev.yaml…");
    await expect(create).toBeDisabled();
    // A template picked meanwhile wins over the file's answer.
    await dialog.getByRole("button", { name: "alpine" }).click();
    await expect(create).toBeEnabled();
    await fake(page, `__fake.releaseRead(${JSON.stringify(DEV)})`);
    await page.waitForTimeout(100);
    await expect(dialog.getByLabel("CPUs")).toHaveValue("4");
    // So does another file, even when the earlier one fails after it.
    await pick(page, BROKEN);
    await pick(page, DEV);
    await fake(page, `__fake.releaseRead(${JSON.stringify(BROKEN)})`);
    await page.waitForTimeout(100);
    await expect(dialog.getByRole("status")).toHaveText("Reading dev.yaml…");
    await fake(page, `__fake.releaseRead(${JSON.stringify(DEV)})`);
    await expect(dialog.getByLabel("CPUs")).toHaveValue("2");
    // Cancel leaves while a file is being read.
    await pick(page, BROKEN);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
  });
});

test("a mount path is kept as typed, even when it starts like the home folder", async ({ page }) => {
  await btn(page, "Edit").click();
  await expect(page.getByLabel("Mount path 2")).toHaveValue("~/code/limadeck");
  await page.getByLabel("Mount path 2").fill("");
  await page.getByLabel("Mount path 2").pressSequentially("/Users/meow");
  await expect(page.getByLabel("Mount path 2")).toHaveValue("/Users/meow");
});

test("deleting needs the name typed; protected instances can't be deleted", async ({ page }) => {
  await page.getByRole("button", { name: "Delete instance" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("default is running. It will be stopped with --force.")).toBeVisible();
  const del = dialog.getByRole("button", { name: "Delete instance" });
  await expect(del).toBeDisabled();
  await dialog.getByPlaceholder("default").fill("defaul");
  await expect(del).toBeDisabled();
  await dialog.getByPlaceholder("default").fill("default");
  await del.click();
  await expect(row(page, "default")).toHaveCount(0, { timeout: 5000 });
  await row(page, "docker").click();
  await page.getByRole("button", { name: "Delete instance" }).click();
  await expect(page.getByRole("dialog")).toContainText("docker is protected");
  await expect(page.getByRole("dialog").getByText("limactl unprotect docker")).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Delete instance" })).toHaveCount(0);
});

test("app menu and menu bar events", async ({ page }) => {
  await fake(page, `__fake.menu("new-vm")`);
  await expect(page.getByRole("dialog")).toContainText("New VM");
  await page.keyboard.press("Escape");
  await fake(page, `__fake.select("fedora")`);
  await expect(page.getByRole("heading", { name: "fedora" })).toBeVisible();
  await fake(page, `__fake.menu("settings")`);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Ghostty" }).click();
  await expect(dialog.getByRole("radio", { name: "Ghostty" })).toHaveAttribute("aria-checked", "true");
  await dialog.getByText("Open LimaDeck at login").click();
  await expect(dialog.getByRole("checkbox")).toBeChecked();
});

test("missing Lima shows install guidance and recovers", async ({ page }) => {
  await page.goto("/?lima=missing");
  await expect(page.getByRole("heading", { name: "LimaDeck needs Lima" })).toBeVisible();
  await expect(page.getByText("brew install lima")).toBeVisible();
  await fake(page, `__fake.fixLima()`);
  await btn(page, "Check again").click();
  await expect(row(page, "default")).toBeVisible();
});

test("an old Lima asks for an upgrade", async ({ page }) => {
  await page.goto("/?lima=tooOld");
  await expect(page.getByRole("heading", { name: "Lima 1.2.1 is too old" })).toBeVisible();
  await expect(page.getByText("brew upgrade lima")).toBeVisible();
});

test("no instances: an empty state that leads to New VM", async ({ page }) => {
  await page.goto("/?instances=none");
  await expect(page.getByRole("heading", { name: "No VMs yet" })).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "New VM" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

// The built-in terminal (ghostty-web on a canvas): its text comes from the
// terminal's buffer, which the app exposes for tests.
const termText = (page: Page, name: string) => page.evaluate((n) => (window as unknown as { __terminalText: (n: string) => string }).__terminalText(n), name);
const typeIn = async (page: Page, name: string, text: string) => {
  await page.getByRole("application", { name: `Terminal for ${name}` }).click();
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
};

test("the built-in terminal: a session per VM that survives switching away", async ({ page }) => {
  await btn(page, "Open shell").click();
  await expect(page.getByRole("application", { name: "Terminal for default" })).toBeVisible();
  await expect.poll(() => termText(page, "default")).toContain("Welcome to the fake shell on default.");
  await typeIn(page, "default", "uname");
  await expect.poll(() => termText(page, "default")).toMatch(/uname\s+Linux/);
  await expect(row(page, "default").getByLabel("Shell session open")).toBeVisible();
  // Another instance shows its details; coming back shows the same session.
  await row(page, "docker").click();
  await expect(page.getByRole("heading", { name: "General" })).toBeVisible();
  await row(page, "default").click();
  // The same terminal is back in the view (its canvas), not only its buffer.
  await expect(page.getByRole("application", { name: "Terminal for default" }).locator("canvas")).toBeVisible();
  expect(await termText(page, "default")).toMatch(/uname\s+Linux/);
  // Details and back through Open shell: still the same session.
  await btn(page, "Details").click();
  await expect(page.getByRole("heading", { name: "General" })).toBeVisible();
  await btn(page, "Open shell").click();
  await expect(page.getByRole("application", { name: "Terminal for default" }).locator("canvas")).toBeVisible();
  expect(await termText(page, "default")).toMatch(/uname\s+Linux/);
  expect((await termText(page, "default")).match(/Welcome/g)).toHaveLength(1);
  // The PTY follows the window's size.
  const before = await page.evaluate(`__fake.shellSize("default")`) as { cols: number };
  await page.setViewportSize({ width: 900, height: 700 });
  await expect.poll(async () => ((await page.evaluate(`__fake.shellSize("default")`)) as { cols: number }).cols).toBeLessThan(before.cols);
});

test("an ended session says why and can reconnect", async ({ page }) => {
  await btn(page, "Open shell").click();
  await expect.poll(() => termText(page, "default")).toContain("Welcome");
  await typeIn(page, "default", "uname");
  await typeIn(page, "default", "exit");
  const ended = page.getByRole("region", { name: "Session ended" });
  await expect(ended).toContainText("The shell exited.");
  await expect(row(page, "default").getByLabel("Shell session open")).toHaveCount(0);
  // The old output stays readable; Reconnect starts a new session below it.
  expect(await termText(page, "default")).toContain("exit");
  await btn(page, "Reconnect").click();
  await expect(ended).toHaveCount(0);
  await expect.poll(async () => (await termText(page, "default")).match(/Welcome/g)?.length).toBe(2);
  // The new session starts below the old output, which is untouched and in order.
  expect(await termText(page, "default")).toMatch(/Welcome[\s\S]*uname\s+Linux[\s\S]*exit\s*\n[\s\S]*Welcome[\s\S]*\$\s*$/);
  await btn(page, "End session").click();
  await expect(ended).toContainText("You ended the session.");
  await btn(page, "Back to details").click();
  await expect(page.getByRole("heading", { name: "General" })).toBeVisible();
});

test("stopping the VM ends its session, without Reconnect", async ({ page }) => {
  await btn(page, "Open shell").click();
  await expect.poll(() => termText(page, "default")).toContain("Welcome");
  await fake(page, `__fake.externalStatus("default", "Stopped")`);
  await expect(page.getByRole("region", { name: "Session ended" })).toContainText("default stopped.");
  await expect(btn(page, "Reconnect")).toHaveCount(0);
});

test("Open shell in: LimaDeck first and default; an external choice opens no session", async ({ page }) => {
  await fake(page, `__fake.menu("settings")`);
  const dialog = page.getByRole("dialog");
  const radios = dialog.getByRole("radio");
  await expect(radios.first()).toHaveAccessibleName("LimaDeck");
  await expect(radios.first()).toHaveAttribute("aria-checked", "true");
  await dialog.getByRole("radio", { name: "Terminal", exact: true }).click();
  await page.keyboard.press("Escape");
  await btn(page, "Open shell").click();
  await expect(page.getByRole("heading", { name: "General" })).toBeVisible();
  await expect(page.getByRole("application")).toHaveCount(0);
});

test("Open shell from the menu bar shows that VM's session", async ({ page }) => {
  await fake(page, `__fake.menuShell("docker")`);
  await expect(page.getByRole("application", { name: "Terminal for docker" })).toBeVisible();
  await expect.poll(() => termText(page, "docker")).toContain("Welcome to the fake shell on docker.");
  await expect(row(page, "docker")).toHaveAttribute("aria-current", "page");
});

test("Open shell after a failed action shows the terminal, and a session that can't start says why", async ({ page }) => {
  await row(page, "flaky").click();
  await btn(page, "Start").click();
  await expect(page.getByText("The VM did not start")).toBeVisible();
  await fake(page, `__fake.menuShell("flaky")`);
  await expect(page.getByRole("region", { name: "Session ended" })).toContainText("flaky is not running. Start it to open a shell.");
  await expect(btn(page, "Reconnect")).toHaveCount(0);
});

const zoomLevel = (page: Page) => page.evaluate(() => document.documentElement.style.getPropertyValue("--zoom"));

test("zoom shortcuts on Linux step the level, stop at the ends, reset to 125%, and are kept", async ({ page }) => {
  await page.goto("/?platform=linux");
  await expect(row(page, "default")).toBeVisible();
  await expect.poll(() => zoomLevel(page)).toBe("1.25");
  await page.keyboard.press("Control+Equal");
  await expect.poll(() => zoomLevel(page)).toBe("1.5");
  await page.keyboard.press("Control+Minus");
  await page.keyboard.press("Control+Minus");
  await expect.poll(() => zoomLevel(page)).toBe("1.1");
  for (let i = 0; i < 6; i++) await page.keyboard.press("Control+Minus");
  await expect.poll(() => zoomLevel(page)).toBe("0.75");
  await page.keyboard.press("Control+0");
  await expect.poll(() => zoomLevel(page)).toBe("1.25");
  for (let i = 0; i < 4; i++) await page.keyboard.press("Control+Shift+Equal");
  await expect.poll(() => zoomLevel(page)).toBe("1.75");
  await page.reload();
  await expect(row(page, "default")).toBeVisible();
  await expect.poll(() => zoomLevel(page)).toBe("1.75");
});

test("zoom shortcuts work while the terminal has focus, and the shell doesn't see them", async ({ page }) => {
  await page.goto("/?platform=linux");
  await row(page, "default").click();
  await btn(page, "Open shell").click();
  await expect.poll(() => termText(page, "default")).toContain("Welcome to the fake shell on default.");
  await page.getByRole("application", { name: "Terminal for default" }).click();
  const before = await termText(page, "default");
  await page.keyboard.press("Control+Equal");
  await page.keyboard.press("Control+0");
  await page.keyboard.press("Control+Minus");
  await expect.poll(() => zoomLevel(page)).toBe("1.1");
  expect(await termText(page, "default")).toBe(before);
});

test("the sidebar starts with Instances and +, with no app name or logo", async ({ page }) => {
  const sidebar = page.locator("aside");
  await expect(sidebar).not.toContainText("LimaDeck");
  await expect(sidebar.locator("svg circle")).toHaveCount(0);
  await expect(sidebar.getByText("Instances", { exact: true })).toBeVisible();
  await sidebar.getByRole("button", { name: "New VM" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("on macOS Instances and + sit below the traffic lights' band; on Linux at the top", async ({ page }) => {
  const top = async () => {
    const aside = (await page.locator("aside").boundingBox())!;
    const plus = (await page.locator("aside").getByRole("button", { name: "New VM" }).boundingBox())!;
    return plus.y - aside.y;
  };
  // The band is 38 physical points: 38 CSS px divided by the zoom.
  const zoom = Number(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--zoom")));
  expect(await top()).toBeGreaterThanOrEqual(38 / zoom);
  await page.goto("/?step=60&platform=linux");
  await expect(row(page, "default")).toBeVisible();
  expect(await top()).toBeLessThan(38 / zoom);
});

test("dragging the sidebar's border resizes it within limits, keeps the width, and a double-click resets it", async ({ page }) => {
  const sidebar = page.locator("aside");
  const handle = page.getByRole("separator", { name: "Resize the sidebar" });
  const width = async () => Math.round((await sidebar.boundingBox())!.width);
  const dragBy = async (dx: number) => {
    const box = (await handle.boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + dx / 2, y, { steps: 4 });
    await page.mouse.move(box.x + box.width / 2 + dx, y, { steps: 4 });
    await page.mouse.up();
  };
  await expect.poll(width).toBe(232);
  await dragBy(80);
  await expect.poll(width).toBe(312);
  await dragBy(400);
  await expect.poll(width).toBe(400);
  await dragBy(-600);
  await expect.poll(width).toBe(180);
  await dragBy(70);
  await expect.poll(width).toBe(250);
  await page.reload();
  await expect.poll(width).toBe(250);
  await handle.dblclick();
  await expect.poll(width).toBe(232);
  await page.reload();
  await expect.poll(width).toBe(232);
});

test("a narrow window squeezes the sidebar without forgetting its width", async ({ page }) => {
  const sidebar = page.locator("aside");
  const width = async () => Math.round((await sidebar.boundingBox())!.width);
  const handle = page.getByRole("separator", { name: "Resize the sidebar" });
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 168, box.y + 200, { steps: 6 });
  await page.mouse.up();
  await expect.poll(width).toBe(400);
  // 600 px of page leaves the main pane its 360 px; the sidebar gives way.
  await page.setViewportSize({ width: 600, height: 760 });
  await expect.poll(width).toBeLessThanOrEqual(241);
  await page.setViewportSize({ width: 1180, height: 760 });
  await expect.poll(width).toBe(400);
  await page.reload();
  await expect.poll(width).toBe(400);
});
