import { defineConfig, devices } from "@playwright/test";

const browserExecutable = process.env.PLAYWRIGHT_EXECUTABLE_PATH;

export default defineConfig({
  testDir: "./e2e",
  timeout: 600_000,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [
        ["github"],
        ["line"],
        ["html", { outputFolder: "playwright-report", open: "never" }],
      ]
    : "list",
  outputDir: "test-results",
  snapshotPathTemplate:
    process.platform === "win32"
      ? "{testDir}/__screenshots__/{testFilePath}/{arg}{ext}"
      : "{testDir}/__screenshots__/{platform}/{testFilePath}/{arg}{ext}",
  expect: {
    timeout: 30_000,
    toHaveScreenshot: {
      animations: "disabled",
      maxDiffPixelRatio: 0.02,
      stylePath: "./e2e/visual-snapshot.css",
    },
  },
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:5173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: process.env.CI ? "off" : "retain-on-failure",
    locale: "en-US",
    timezoneId: "UTC",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        ...(browserExecutable
          ? { launchOptions: { executablePath: browserExecutable } }
          : process.env.CI
            ? { channel: "chrome" }
            : {}),
      },
    },
  ],
});
