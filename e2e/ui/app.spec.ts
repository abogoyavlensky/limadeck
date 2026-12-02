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

test("start streams output, pauses actions, and returns to the details", async ({ page }) => {
  await row(page, "ubuntu-lts").click();
  await fake(page, "__fake.hold()");
  await btn(page, "Start").click();
  await expect(row(page, "ubuntu-lts")).toContainText("Starting…");
  await expect(page.getByText("Actions are paused until the start finishes")).toBeVisible();
  await expect(page.getByRole("log", { name: "Output" })).toContainText("Using the existing instance");
  await expect(btn(page, "Stop")).toBeDisabled();
  // Other instances stay usable meanwhile.
  await row(page, "default").click();
  await expect(btn(page, "Stop")).toBeEnabled();
  await row(page, "ubuntu-lts").click();
  await expect(page.getByText("Actions are paused until the start finishes")).toBeVisible();
  await fake(page, "__fake.release()");
  await expect(page.getByRole("heading", { name: "General" })).toBeVisible({ timeout: 5000 });
  await expect(row(page, "ubuntu-lts")).toContainText("Running");
  await expect(btn(page, "Open shell")).toBeVisible();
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
  await btn(page, "Back to details").click();
  await expect(page.getByRole("heading", { name: "General" })).toBeVisible();
  await expect(row(page, "flaky")).toContainText("Stopped");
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
  await dialog.getByRole("button", { name: "Create VM" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row(page, "tiny")).toContainText(/Creating…/);
  await expect(page.getByRole("log", { name: "Output" })).toContainText("Downloaded the image");
  await expect(page.getByRole("heading", { name: "General" })).toBeVisible({ timeout: 8000 });
  await expect(row(page, "tiny")).toContainText("Running");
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
