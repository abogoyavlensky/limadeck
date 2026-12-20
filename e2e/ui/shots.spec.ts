// Screenshots of every screen, for reviewing against docs/design. Not run
// by default: SHOTS=dir npx playwright test shots
import { test } from "@playwright/test";

const dir = process.env.SHOTS;
test.skip(!dir, "set SHOTS to a directory to take screenshots");
// The default window (1280×820) at the default 125% zoom, drawn the way the
// webview's zoom draws it: fewer CSS px, more device pixels per CSS px.
test.use({ viewport: { width: 1024, height: 656 }, deviceScaleFactor: 1.25 });

test("screens", async ({ page }) => {
  const shot = (name: string) => page.screenshot({ path: `${dir}/${name}.png` });
  await page.goto("/");
  await page.getByRole("button", { name: /^default/ }).waitFor();
  await shot("main");
  await page.getByRole("button", { name: /^fedora/ }).click();
  await shot("broken");
  await page.getByRole("button", { name: /^ubuntu-lts/ }).click();
  await page.evaluate("__fake.hold()");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByText("READY").waitFor();
  await shot("starting");
  await page.evaluate("__fake.release()");
  await page.getByRole("button", { name: /^flaky/ }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByText("The VM did not start").waitFor();
  await shot("failed");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("CPUs").fill("2");
  await shot("edit-stopped");
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: /^default/ }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("CPUs").fill("6");
  await page.getByLabel("Memory (GiB)").fill("8");
  await shot("edit");
  await page.getByRole("button", { name: "YAML" }).click();
  await page.waitForTimeout(600);
  await shot("edit-yaml");
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "New VM" }).first().click();
  await page.waitForTimeout(300);
  await shot("create");
  await page.getByRole("button", { name: "Use a YAML file…" }).click();
  await page.waitForTimeout(300);
  await shot("create-yaml");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Delete instance" }).click();
  await page.waitForTimeout(400);
  await shot("delete");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Open shell", exact: true }).click();
  await page.waitForFunction(() => (window as unknown as { __terminalText: (n: string) => string }).__terminalText("default").includes("Welcome"));
  await page.getByRole("application", { name: "Terminal for default" }).click();
  for (const cmd of ["uname -a", "seq", "ls"]) {
    await page.keyboard.type(cmd);
    await page.keyboard.press("Enter");
  }
  await page.waitForTimeout(300);
  await shot("terminal");
  await page.keyboard.type("exit");
  await page.keyboard.press("Enter");
  await page.getByText("The shell exited.").waitFor();
  await shot("terminal-ended");
  await page.goto("/?lima=missing");
  await page.getByText("LimaDeck needs Lima").waitFor();
  await shot("lima-missing");
  await page.goto("/?instances=none");
  await page.getByText("No VMs yet").waitFor();
  await shot("empty");
});
