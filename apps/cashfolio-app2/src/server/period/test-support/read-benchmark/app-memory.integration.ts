import { fork } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { connect, createServer, type Server } from "node:net";
import { chromium, type Page, type Request } from "@playwright/test";
import { describe, it, expect } from "vitest";
import { privateRedis, useBenchmark } from "./environment";
import { expected, seed } from "./fixtures";
import { RESOURCE_LIMITS } from "../../../../shared/resources/resource-limits";
import { REPORT_HISTORY_YEARS } from "../../../../shared/reporting/history-window-policy";

type Sample = { peakKiB: number; heapLimit: number; attempts: number };

const host = "127.0.0.1";
async function listen(server: Server) {
  server.listen(0, host);
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Expected loopback port");
  return address.port;
}

// The app uses REDIS_URL. Forward only this disposable socket on loopback,
// retaining the same app credentials and ACL as the matrix.
async function startApp() {
  const { path, username, password } = privateRedis();
  const bridge = createServer((client) => {
    const upstream = connect(path);
    upstream.on("error", () => client.destroy());
    client.on("error", () => upstream.destroy());
    client.pipe(upstream).pipe(client);
  });
  const redisPort = await listen(bridge);
  const reservation = createServer();
  const port = String(await listen(reservation));
  reservation.close();
  const base = "http://" + host + ":" + port;
  const server = fork(".output-e2e/server/index.mjs", [], {
    execArgv: ["--max-old-space-size=512"],
    silent: true,
    env: {
      APP_ENVIRONMENT: "e2e",
      PERIOD_READ_MEMORY: "1",
      E2E_AUTH_EXTERNAL_ID: "fixture-owner",
      ENABLED_UI_LANGUAGES: "en",
      BASE_URL: base,
      NITRO_HOST: host,
      NITRO_PORT: port,
      SESSION_SECRET: randomBytes(32).toString("hex"),
      DATABASE_URL: process.env.DATABASE_URL,
      REDIS_URL:
        "redis://" + username + ":" + password + "@" + host + ":" + redisPort,
      PERIOD_BASE_CACHE_ENV: "period-memory",
    },
  });
  const exited = once(server, "exit");
  const samples: Sample[] = [];
  server.on("message", (message: Sample & { type: string }) => {
    if (message.type === "memory") samples.push(message);
  });
  server.stderr!.pipe(process.stderr, { end: false });
  const ready = new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("E2E server startup timed out")),
      30_000,
    );
    timeout.unref();
    server.stdout!.on("data", (line: Buffer) => {
      if (line.toString().includes("Listening on")) {
        clearTimeout(timeout);
        resolve();
      }
    });
  });
  async function stop() {
    // Pooled DB/Redis sockets can outlive Nitro's HTTP shutdown.
    const timeout = setTimeout(() => server.kill("SIGKILL"), 5000);
    try {
      if (server.kill()) await exited;
    } finally {
      clearTimeout(timeout);
      bridge.close();
    }
  }
  try {
    await Promise.race([
      ready,
      exited.then(() => {
        throw new Error("App exited during startup");
      }),
    ]);
    return { base, stop, samples };
  } catch (error) {
    await stop();
    throw error;
  }
}

async function observe(page: Page) {
  const checkpoints: { bytes: number; step: number; remaining: number }[] = [];
  const errors: number[] = [];
  const requests: Request[] = [];
  page.on("response", (res) => {
    if (res.status() >= 400) errors.push(res.status());
  });
  page.on("requestfinished", (request) => {
    if (request.url().includes("/_serverFn/")) requests.push(request);
  });
  await page.route("**/_serverFn/**", async (route) => {
    if (route.request().url().includes("continuation")) {
      const { admin } = privateRedis();
      const keys = await admin.keys("valuation:read:*");
      for (const key of keys) {
        const raw = await admin.get(key);
        if (raw) {
          const { step, expires } = JSON.parse(raw);
          checkpoints.push({
            bytes: Buffer.byteLength(raw),
            step,
            remaining: expires - Date.now(),
          });
        }
      }
    }
    await route.continue();
  });
  return { checkpoints, errors, requests };
}

type Observation = Awaited<ReturnType<typeof observe>>;
type App = Awaited<ReturnType<typeof startApp>>;

async function verifyTransport(
  app: App,
  observation: Observation,
  route: string,
  ms: number,
  years: number,
) {
  const { requests, checkpoints, errors } = observation;
  const rows = app.samples.splice(0);
  const peakKiB = Math.max(...rows.map((r) => r.peakKiB));
  const maxAttempts = Math.max(...rows.map((r) => r.attempts));
  const reads = requests.splice(0);
  const historyPages = reads.filter(
    (r) =>
      r.url().includes("lifetimePeriod") && !r.url().includes("continuation"),
  ).length;
  const payloads = await Promise.all(
    reads.map(async (r) => (await r.sizes()).responseBodySize),
  );
  const slowest = Math.max(...reads.map((r) => r.timing().responseEnd));
  const attempts = rows.reduce((n, r) => n + r.attempts, 0);
  console.info(
    "APP",
    JSON.stringify({
      route,
      ms,
      peakKiB,
      heapLimit: rows.at(-1)?.heapLimit,
      maxAttempts,
      attempts,
      slowest,
      historyPages,
      payloads,
      checkpoints: checkpoints.slice(),
      errors,
    }),
  );
  expect(errors).toEqual([]);
  expect(peakKiB).toBeGreaterThan(0);
  expect(peakKiB).toBeLessThan(1024 * 1024);
  expect(maxAttempts).toBeLessThanOrEqual(RESOURCE_LIMITS.providerAttempts);
  expect(slowest).toBeGreaterThan(0);
  expect(slowest).toBeLessThan(RESOURCE_LIMITS.readMs);
  if (route === "report") {
    expect(historyPages).toBe(Math.ceil(years / REPORT_HISTORY_YEARS));
    expect(attempts).toBeGreaterThan(RESOURCE_LIMITS.providerAttempts);
  } else {
    expect(Math.max(...payloads)).toBeGreaterThan(10 * 1024 * 1024);
  }
}

async function navigate(page: Page, app: App, e: ReturnType<typeof expected>) {
  page.setDefaultTimeout(120000);
  const observation = await observe(page);
  for (const route of ["report", "transactions"]) {
    const start = performance.now();
    const path =
      route === "report"
        ? "dashboard?period=all-time"
        : "transactions?period=" + e.pin;
    await page.goto("/" + e.accountBookId + "/" + path);
    if (route === "report") {
      await page.getByRole("group", { name: /1922/ }).first().waitFor();
    } else {
      await page
        .getByRole("grid", { name: "Transactions", exact: true })
        .waitFor();
    }
    await verifyTransport(
      app,
      observation,
      route,
      performance.now() - start,
      e.years,
    );
  }
  expect(observation.checkpoints.length).toBeGreaterThan(0);
  for (const point of observation.checkpoints) {
    expect(point.bytes).toBeLessThanOrEqual(2 * 1024 * 1024);
    expect(point.step).toBeLessThan(128);
    expect(point.remaining).toBeGreaterThan(0);
    expect(point.remaining).toBeLessThanOrEqual(900000);
  }
}

describe.runIf(process.env.PERIOD_READ_MEMORY === "1")(
  "isolated app RSS",
  () => {
    useBenchmark();
    it("serves an oversized All Time report, its History and pinned Transactions", async () => {
      const fixture = await seed("oversized", true);
      const e = expected(fixture, "all-time");
      const browser = await chromium.launch();
      try {
        const app = await startApp();
        try {
          await navigate(await browser.newPage({ baseURL: app.base }), app, e);
        } finally {
          await app.stop();
        }
      } finally {
        await browser.close();
      }
    }, 300000);
  },
);
