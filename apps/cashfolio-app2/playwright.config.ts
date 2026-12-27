import { defineConfig, devices } from "@playwright/test";
import { randomBytes } from "node:crypto";

const databaseUrl =
  process.env.DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:5433/postgres?schema=public";
const baseUrl = process.env.BASE_URL ?? "http://127.0.0.1:4173";
const webServerUrl = new URL(baseUrl);
const webServerHost = webServerUrl.hostname;
const webServerPort =
  webServerUrl.port || (webServerUrl.protocol === "https:" ? "443" : "80");
const workers = process.env.CI
  ? Number.parseInt(process.env.E2E_WORKERS ?? "2", 10)
  : 1;

export default defineConfig({
  testDir: "./e2e/tests",
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  fullyParallel: false,
  workers: Number.isFinite(workers) && workers > 0 ? workers : 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  outputDir: "test-results",
  reporter: process.env.CI
    ? [
        ["./e2e/sharding/reporter.ts"],
        ["line"],
        ["html", { outputFolder: "playwright-report", open: "never" }],
        ["json", { outputFile: "test-results/results.json" }],
      ]
    : [
        ["./e2e/sharding/reporter.ts"],
        ["list"],
        ["html", { outputFolder: "playwright-report", open: "never" }],
      ],
  use: {
    baseURL: baseUrl,
    trace: process.env.CI ? "on-first-retry" : "retain-on-failure",
    screenshot: "only-on-failure",
    video: process.env.CI ? "on-first-retry" : "retain-on-failure",
  },
  webServer: {
    command:
      "pnpm build:e2e && pnpm test:e2e-build-boundary && node .output-e2e/server/index.mjs",
    url: baseUrl,
    reuseExistingServer: false,
    timeout: 300_000,
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      BASE_URL: baseUrl,
      APP_ENVIRONMENT: "e2e",
      ENABLED_UI_LANGUAGES: "en,de,es",
      USE_BROWSER_LANGUAGE_ON_SIGNUP: "false",
      // Keep existing Return lifecycle coverage enabled in the E2E server.
      ACCOUNTS_LIST_RETURN_ENABLED: "true",
      ACCOUNT_DETAIL_RETURN_ENABLED: "true",
      // Auth is bypassed in E2E, but listing references still use real signing.
      SESSION_SECRET: randomBytes(32).toString("hex"),
      HOST: webServerHost.replace(/^\[|\]$/g, ""),
      NITRO_HOST: webServerHost.replace(/^\[|\]$/g, ""),
      PORT: webServerPort,
      NITRO_PORT: webServerPort,
      E2E_AUTH_EXTERNAL_ID: process.env.E2E_AUTH_EXTERNAL_ID ?? "e2e-user",
    },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
