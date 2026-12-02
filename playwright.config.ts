import { defineConfig, devices } from "@playwright/test";

// UI tests: the real frontend in Chromium against the fake backend
// (src/lib/fake.ts). The end-to-end suite against the real app and real
// Lima is in e2e/app (WebdriverIO + tauri-driver, see e2e/README.md).
export default defineConfig({
  testDir: "e2e/ui",
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:1420",
    trace: "retain-on-failure",
    viewport: { width: 1180, height: 760 },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1180, height: 760 } } }],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:1420",
    reuseExistingServer: !process.env.CI,
  },
});
