import { afterEach, beforeEach, expect, vi } from "vitest";
import { withUserResourceRequest } from "../../test-support/resource-request";
import { ARCHIVE_PREFIX } from "../keys";
import { runPriceRead } from "./work.server";
import {
  getSecurityToCurrencyExchangeRateDetails,
  getCurrencyExchangeRateDetails,
} from "../rate-lookups.server";

const mocks = vi.hoisted(() => ({
  revision: vi.fn(),
  redis: vi.fn(),
  fetch: vi.fn(),
  usage: vi.fn(),
}));
vi.mock("../../../prisma.server", () => ({
  prisma: { accountBook: { findUniqueOrThrow: mocks.revision } },
}));
vi.mock("../../../redis.server", () => ({ getRedisClient: mocks.redis }));
vi.mock("../provider-usage-db.server", () => ({
  writeProviderUsage: mocks.usage,
}));
vi.mock(import("../provider-logging"), async (original) => ({
  ...(await original()),
  logProviderInfo: vi.fn(),
  logProviderWarn: vi.fn(),
}));

const values = new Map<string, string>();
const deadlines = new Map<string, number>();

// Dispatch queued commands together before delivering any replies. A failed
// command in EXEC does not roll back the preceding commands.
class Transaction {
  private queue: (() => unknown)[] = [];
  private enqueue(command: (...args: unknown[]) => unknown) {
    return (...args: unknown[]): Transaction => {
      this.queue.push(() => command(...args));
      return this;
    };
  }
  expire = this.enqueue(redis.expire);
  pTTL = this.enqueue(redis.pTTL);
  ts = {
    add: this.enqueue(redis.ts.add),
    revRange: this.enqueue(redis.ts.revRange),
  };
  exec() {
    return Promise.all(this.queue.map((command) => command()));
  }
  execTyped = this.exec;
}

const redis = {
  multi: () => new Transaction(),
  get: async (key: string) => values.get(key) ?? null,
  setEx: async (key: string, _ttl: number, value: string) =>
    values.set(key, value),
  set: async (key: string, value: string, options?: { NX?: boolean }) => {
    if (!options?.NX || !values.has(key)) values.set(key, value);
  },
  getDel: async (key: string) => {
    const v = values.get(key);
    values.delete(key);
    return v;
  },
  exists: async (key: string) => (values.has(key) ? 1 : 0),
  del: async (keys: string | string[]) => {
    for (const key of [keys].flat()) {
      deadlines.delete(key);
      values.delete(key);
    }
  },
  expire: vi.fn(),
  pTTL: vi.fn(),
  ts: { add: vi.fn(), range: vi.fn(), revRange: vi.fn() },
};
const query = { accountBookId: "book", period: "10y-2025" };
const day = new Date("2025-01-02T00:00:00Z");
let serial = 0;
beforeEach(() => {
  values.clear();
  vi.resetAllMocks();
  deadlines.clear();
  redis.pTTL.mockImplementation(async (key: string) => {
    if (!values.has(key)) return -2;
    const deadline = deadlines.get(key);
    return deadline === undefined ? -1 : deadline - Date.now();
  });
  redis.expire.mockImplementation(
    async (key: string, seconds: number, condition: string) => {
      if (!values.has(key) || (condition === "NX" && deadlines.has(key)))
        return 0;
      if (seconds === 0) values.delete(key);
      else deadlines.set(key, Date.now() + seconds * 1000);
      return 1;
    },
  );
  redis.ts.add.mockImplementation(
    async (key: string, timestamp: number, rate: number) => {
      if (!key.startsWith(ARCHIVE_PREFIX)) return;
      const samples = JSON.parse(values.get(key) ?? "{}");
      samples[timestamp] = rate;
      values.set(key, JSON.stringify(samples));
    },
  );
  redis.ts.revRange.mockImplementation(
    async (key: string, _from: string, to: number) => {
      const samples = JSON.parse(values.get(key) ?? "{}");
      const timestamp = Math.max(
        ...Object.keys(samples)
          .map(Number)
          .filter((t) => t <= to),
      );
      return Number.isFinite(timestamp)
        ? [{ timestamp, value: samples[timestamp] }]
        : [];
    },
  );
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-03T00:06:00Z"));
  vi.stubGlobal("fetch", mocks.fetch);
  vi.stubEnv("PERIOD_BASE_CACHE_ENV", "test");
  for (const provider of ["CURRENCYLAYER", "COINLAYER", "MARKETSTACK"])
    vi.stubEnv(provider + "_API_KEY", "test-" + serial++);
  mocks.revision.mockResolvedValue({ periodCacheRevision: "r1" });
  mocks.redis.mockResolvedValue(redis);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function request<T>(operation: () => Promise<T>, user = "user") {
  let value!: T;
  const response = await withUserResourceRequest(user, async () => {
    value = await operation();
  });
  expect(response.status).toBe(200);
  return value;
}

const usd = (date: Date) =>
  getCurrencyExchangeRateDetails({
    sourceCurrency: "USD",
    targetCurrency: "CHF",
    date,
  });
const stock = (date: Date) =>
  getSecurityToCurrencyExchangeRateDetails({
    symbol: "ABC",
    tradeCurrency: "USD",
    targetCurrency: "USD",
    date,
  });
const restricted = () =>
  Response.json({ success: false, error: { code: 105 } });
const single = () =>
  Response.json({ success: true, quotes: { USDCHF: 0.925 } });
const timeframe = (quotes: unknown) =>
  Response.json({
    success: true,
    timeframe: true,
    start_date: "2026-01-01",
    end_date: "2026-01-02",
    source: "USD",
    quotes,
  });

export {
  request,
  mocks,
  values,
  redis,
  query,
  day,
  usd,
  stock,
  restricted,
  single,
  timeframe,
  runPriceRead,
};
