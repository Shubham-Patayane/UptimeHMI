import { defineConfig } from "@playwright/test";
import { accountsUrl, freshUrl, modbusPort, plcPort, projectsUrl } from "./e2e/servers.ts";

const serve = (name: string) => `node e2e/serve.mjs ${name}`;

/**
 * Browser tests against the real Python servers, each with an empty data folder of its own.
 * They need the built app: run `pnpm build` first.
 */
export default defineConfig({
  testDir: "e2e",
  outputDir: "e2e/.run/results",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 3,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI
    ? [["github"], ["html", { outputFolder: "e2e/.run/report", open: "never" }]]
    : [["list"]],
  use: {
    baseURL: projectsUrl,
    viewport: { width: 1440, height: 900 },
    // Windows PCs have Edge. Elsewhere, `playwright install chromium` provides the browser.
    channel: process.platform === "win32" && !process.env.CI ? "msedge" : undefined,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    { command: serve("projects"), url: `${projectsUrl}/api/me`, reuseExistingServer: false },
    // Answers 401 until somebody signs in, so only its port is checked.
    { command: serve("accounts"), port: Number(new URL(accountsUrl).port) },
    { command: serve("fresh"), url: `${freshUrl}/api/me`, reuseExistingServer: false },
    // The simulated PLC has one fixed port. One that already runs is used; the tests only read from it.
    { command: serve("plc"), port: plcPort, reuseExistingServer: true },
    { command: serve("modbus"), port: modbusPort, reuseExistingServer: true },
  ],
});
