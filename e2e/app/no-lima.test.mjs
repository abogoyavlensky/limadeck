// Started with LIMACTL pointing nowhere (see run.sh): the app must explain
// how to install Lima rather than fail.
import { after, before, test } from "node:test";
import { button, launch, text, waitFor } from "./driver.mjs";

let driver;
before(async () => {
  driver = await launch();
});
after(async () => {
  await driver?.quit();
});

test("phase 0: missing Lima shows install guidance with a re-check", async () => {
  await waitFor(driver, text("LimaDeck needs Lima", "h1"), 30_000);
  await waitFor(driver, text("brew install lima", "code"));
  await waitFor(driver, button("Check again"));
});
