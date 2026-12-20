import { defineConfig } from "@playwright/test";
import { createId } from "@paralleldrive/cuid2";
import base from "./playwright.config";

const server = base.webServer;
if (!server || Array.isArray(server))
  throw new Error("Expected one E2E server.");
if (
  !server.url ||
  !["localhost", "127.0.0.1"].includes(new URL(server.url).hostname)
)
  throw new Error("History benchmark requires a local BASE_URL.");
const redis = new URL(process.env.REDIS_URL ?? "redis://invalid");
if (
  redis.protocol !== "redis:" ||
  !["localhost", "127.0.0.1"].includes(redis.hostname)
)
  throw new Error(
    "Set REDIS_URL to a dedicated, empty local Redis 8 instance.",
  );
if (
  !process.env.DATABASE_URL ||
  new URL(process.env.DATABASE_URL).pathname !== "/history_e2e"
)
  throw new Error(
    "Set DATABASE_URL to the dedicated history_e2e test database.",
  );

export default defineConfig({
  ...base,
  testDir: "./e2e/history-benchmark",
  // Isolated fixtures use fresh book IDs. Never run the suite-wide TRUNCATE.
  globalSetup: undefined,
  workers: 1,
  retries: 0,
  timeout: 20 * 60_000,
  expect: { timeout: 120_000 },
  reporter: "list",
  outputDir: "test-results/history-benchmark",
  webServer: {
    ...server,
    env: {
      ...server.env,
      VITE_HISTORY_BENCHMARK: "1",
      HISTORY_BENCHMARK: "1",
      COINLAYER_API_KEY: "",
      CURRENCYLAYER_API_KEY: "",
      MARKETSTACK_API_KEY: "",
      PERIOD_BASE_CACHE_ENV: `history-benchmark-${createId()}`,
    },
  },
});
