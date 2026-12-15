import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "retain-on-failure",
    timezoneId: "Asia/Taipei",
  },
  projects: [
    {
      name: "desktop-webkit",
      testMatch: /(?:interaction-regression|daily-tasks)\.spec\.ts/,
      use: { browserName: "webkit", viewport: { width: 1280, height: 720 } },
    },
    {
      name: "desktop",
      testIgnore: /app\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "mobile",
      testMatch: /(?:app|daily-tasks)\.spec\.ts/,
      use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" },
    },
    {
      name: "iphone-safari",
      testMatch: /(?:app|daily-tasks)\.spec\.ts/,
      use: { ...devices["iPhone 13"] },
    },
  ],
  // Serve a separate, credential-free demo build, even when production is configured.
  webServer: {
    command:
      "npm run build -- --outDir dist-test && npm run preview -- --outDir dist-test --port 4173",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: false,
    env: {
      VITE_SUPABASE_URL: "",
      VITE_SUPABASE_PUBLISHABLE_KEY: "",
      GITHUB_ACTIONS: "",
    },
  },
});
