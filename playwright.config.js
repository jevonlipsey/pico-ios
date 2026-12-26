import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT) || 5273;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  workers: 4,
  timeout: 40_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  outputDir: `node_modules/.cache/playwright-${PORT}`,
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chrome",
      use: {
        ...devices["iPhone 14"],
        defaultBrowserType: "chromium",
        channel: "chrome",
        // its crash handler can outlive the browser and keep the test run from ending
        launchOptions: { args: ["--disable-crashpad-for-testing"] },
      },
    },
  ],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: true,
  },
});
