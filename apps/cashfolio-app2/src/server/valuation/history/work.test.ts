import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { withUserResourceRequest } from "../../test-support/resource-request";
import { resourceStorage } from "../../resource-scope.server";
import { consumeProviderAttempt } from "../../resource-context.server";
import { addUtcDays } from "../../../shared/date";
import { toMoney } from "../../../shared/money";
import { completeRead, isPending, stepInput } from "./continuation";
import { runPriceRead } from "./work.server";
import { priceWork } from "./scope.server";
import {
  getSecurityToCurrencyExchangeRateDetails,
  getCurrencyExchangeRateDetails,
} from "../rate-lookups.server";
import { convertBookingValueToReference } from "../reference-conversion.server";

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
const redis = {
  get: async (key: string) => values.get(key) ?? null,
  setEx: async (key: string, _ttl: number, value: string) =>
    values.set(key, value),
  set: async (key: string, value: string) => values.set(key, value),
  getDel: async (key: string) => {
    const v = values.get(key);
    values.delete(key);
    return v;
  },
  exists: async (key: string) => (values.has(key) ? 1 : 0),
  del: async (key: string) => values.delete(key),
  expire: vi.fn(),
  ts: { add: vi.fn(), range: vi.fn(), revRange: vi.fn() },
};
const query = { accountBookId: "book", period: "10y-2025" };
const day = new Date("2025-01-02T00:00:00Z");
let serial = 0;
beforeEach(() => {
  values.clear();
  vi.resetAllMocks();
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

it("shares complete timeframes, caps publication and keeps the original Decimal conversion order", async () => {
  mocks.fetch.mockImplementation((input: string) => {
    const url = new URL(input);
    expect(url.searchParams.get("end_date")).toBe("2026-01-02");
    const code = url.searchParams.get("currencies");
    const value = code === "CHF" ? 0.92456789 : 1.21567893;
    return timeframe({
      "2026-01-01": { ["USD" + code]: value },
      "2026-01-02": { ["USD" + code]: value },
    });
  });
  const read = () =>
    convertBookingValueToReference({
      unit: "CURRENCY",
      currency: "EUR",
      symbol: null,
      tradeCurrency: null,
      cryptocurrency: null,
      date: new Date("2026-01-05"),
      value: toMoney("-12475.255553"),
      referenceCurrency: "CHF",
      exchangeRateByKey: new Map(),
    });
  const actual = await request(() =>
    runPriceRead("overview", query, undefined, async () => {
      const [first, second] = await Promise.all([
        read(),
        usd(new Date("2026-01-01")),
      ]);
      expect(second.rate?.toString()).toBe("0.92456789");
      return first?.toString();
    }),
  );
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
  values.clear();
  mocks.fetch.mockImplementation((input: string) => {
    const code = new URL(input).searchParams.get("currencies");
    return Response.json({
      success: true,
      quotes: { ["USD" + code]: code === "CHF" ? 0.92456789 : 1.21567893 },
    });
  });
  expect(actual).toBe((await request(read))?.toString());
});

it("checks an absent FX symbol by day and honors explicit no-data without guessing a predecessor", async () => {
  mocks.fetch
    .mockResolvedValueOnce(
      timeframe({ "2026-01-01": { USDCHF: 1 }, "2026-01-02": {} }),
    )
    .mockResolvedValueOnce(
      Response.json({ success: false, error: { code: 106 } }),
    );
  expect(
    await request(() =>
      runPriceRead(
        "annual",
        { accountBookId: "book", annualReport: true },
        undefined,
        () => usd(new Date("2026-01-02")),
      ),
    ),
  ).toEqual({ rate: null, source: "missing" });
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
  expect(mocks.fetch.mock.calls[1][0]).toContain("historical?");
});

it("backtracks stock gaps through all validated pages and preserves the original date", async () => {
  const page = (date: string, close: number, offset: number) =>
    Response.json({
      data: [{ date, symbol: "ABC", close, price_currency: "USD" }],
      pagination: { total: 2, count: 1, offset },
    });
  mocks.fetch
    .mockResolvedValueOnce(page("2025-01-01", 120.35, 0))
    .mockResolvedValueOnce(page("2025-01-03", 999, 1));
  const result = await request(() =>
    runPriceRead("gain", query, undefined, () => stock(day)),
  );
  expect(result).toEqual({ rate: toMoney("120.35"), source: "provider" });
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
  expect(redis.ts.add.mock.calls[0][1]).toBe(Date.parse("2025-01-01"));
});

it("uses the existing bounded day backtrack and fails a throttled request without a retry", async () => {
  mocks.fetch
    .mockImplementationOnce(restricted)
    .mockImplementation(() => Response.json({ data: [] }));
  expect(
    await request(() =>
      runPriceRead("gain", query, undefined, () => stock(day)),
    ),
  ).toEqual({ rate: null, source: "missing" });
  expect(mocks.fetch).toHaveBeenCalledTimes(32);
  mocks.fetch.mockResolvedValueOnce(
    Response.json({ error: { code: 429 } }, { status: 429 }),
  );
  await expect(
    request(() =>
      runPriceRead("gain", query, undefined, () =>
        stock(new Date("2025-05-02")),
      ),
    ),
  ).rejects.toThrow("429");
  expect(mocks.fetch).toHaveBeenCalledTimes(33);
});

it("never publishes or caches a failed later page", async () => {
  mocks.fetch
    .mockResolvedValueOnce(
      Response.json({
        data: [{ symbol: "ABC", date: "2025-01-02", close: 42 }],
        pagination: { total: 2, count: 1, offset: 0 },
      }),
    )
    .mockResolvedValueOnce(
      Response.json({ error: { code: 503 } }, { status: 503 }),
    );
  await expect(
    request(() => runPriceRead("gain", query, undefined, () => stock(day))),
  ).rejects.toThrow("503");
  expect(redis.ts.add).not.toHaveBeenCalled();
  expect(values.size).toBe(0);
});

async function pending() {
  mocks.fetch.mockImplementationOnce(restricted).mockImplementation(single);
  const result = await request(() =>
    runPriceRead("overview", query, undefined, async () => {
      for (let i = 0; i < 248; i++) consumeProviderAttempt();
      await usd(day);
      await usd(addUtcDays(day, 1));
      return "unexpected";
    }),
  );
  if (!isPending(result)) throw new Error("Expected a pending step.");
  expect(Object.keys(result)).toEqual(["continuation"]);
  return stepInput(result, query).continuation!;
}

it("resumes once across request contexts with no duplicate probes or mixed users, readers, books, revisions or spans", async () => {
  const token = await pending();
  const read = vi.fn(async () => {
    const rates = await Promise.all([usd(day), usd(addUtcDays(day, 1))]);
    expect(resourceStorage.getStore()?.attempts.size).toBe(1);
    return rates.map((r) => r.rate?.toString());
  });
  const resume = (q = query, user = "user", reader = "overview") =>
    request(() => runPriceRead(reader, q, token, read), user);
  await expect(resume({ ...query, accountBookId: "other" })).rejects.toThrow(
    "expired",
  );
  await expect(resume({ ...query, period: "5y-2025" })).rejects.toThrow(
    "expired",
  );
  await expect(resume(query, "other")).rejects.toThrow("expired");
  await expect(resume(query, "user", "gain")).rejects.toThrow("expired");
  mocks.revision.mockResolvedValueOnce({ periodCacheRevision: "r2" });
  await expect(resume()).rejects.toThrow("expired");
  expect(read).not.toHaveBeenCalled();
  expect(await resume()).toEqual(["0.925", "0.925"]);
  expect(mocks.fetch).toHaveBeenCalledTimes(3);
  await expect(resume()).rejects.toThrow("expired");
});

it("rejects changed publication, expired work, corrupt input and unbound continuations", async () => {
  const token = await pending();
  const read = vi.fn(async () => true);
  const resume = () =>
    request(() => runPriceRead("overview", query, token, read));
  vi.setSystemTime(new Date("2026-01-03T00:04:00Z"));
  await expect(resume()).rejects.toThrow("expired");
  vi.setSystemTime(new Date("2026-01-03T01:00:00Z"));
  await expect(resume()).rejects.toThrow("expired");
  expect(() => stepInput({ continuation: "../bogus" }, query)).toThrow(
    "Invalid",
  );
  await expect(runPriceRead("overview", query, token, read)).rejects.toThrow(
    "expired",
  );
  expect(read).not.toHaveBeenCalled();
});

it("keeps old quotes separately and expires their storage", async () => {
  mocks.fetch.mockImplementationOnce(restricted).mockImplementation(single);
  const date = new Date("2010-01-01");
  await request(() =>
    runPriceRead("ledger", query, undefined, () => usd(date)),
  );
  const key = redis.ts.add.mock.calls[0][0];
  expect(key).toContain("archive:v1:2010:");
  expect(redis.expire).toHaveBeenCalledWith(key, 86400);
  values.set(key, "sample");
  redis.ts.range.mockResolvedValue([
    { timestamp: date.getTime(), value: 0.925 },
  ]);
  expect(
    await request(() =>
      runPriceRead("ledger", query, undefined, () => usd(date)),
    ),
  ).toEqual({ rate: toMoney("0.925"), source: "timeSeries" });
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
});

it("preserves shorter and standalone reads and rejects changes before publication", async () => {
  const read = async () => !!priceWork.getStore();
  expect(
    await request(() =>
      runPriceRead("overview", { ...query, period: "2025" }, undefined, read),
    ),
  ).toBe(false);
  expect(
    await request(() =>
      runPriceRead("history", { accountBookId: "book" }, undefined, read),
    ),
  ).toBe(false);
  mocks.revision.mockResolvedValueOnce({ periodCacheRevision: "start" });
  await expect(
    request(() => runPriceRead("ledger", query, undefined, read)),
  ).rejects.toThrow("book changed");
});

it("does not request another step after navigation or a failure", async () => {
  const controller = new AbortController();
  const step = vi.fn(async () => {
    controller.abort();
    return { continuation: "next" };
  });
  await expect(
    completeRead(step)({ data: query, signal: controller.signal }),
  ).rejects.toThrow();
  expect(step).toHaveBeenCalledOnce();
  const rejected = vi.fn().mockRejectedValue(new Error("429"));
  await expect(completeRead(rejected)({ data: query })).rejects.toThrow("429");
  expect(rejected).toHaveBeenCalledOnce();
});

it("yields on elapsed time with room left in the original deadline", async () => {
  mocks.fetch.mockImplementationOnce(restricted).mockImplementation(single);
  const read = async () => {
    await usd(day);
    vi.setSystemTime(Date.now() + 36_000);
    return usd(addUtcDays(day, 1));
  };
  expect(
    isPending(
      await request(() => runPriceRead("overview", query, undefined, read)),
    ),
  ).toBe(true);
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
});

it("fails closed if a cursor cannot move to another process", async () => {
  const token = await pending();
  mocks.redis.mockResolvedValue(null);
  const read = vi.fn(async () => true);
  await expect(
    request(() => runPriceRead("overview", query, token, read)),
  ).rejects.toThrow("shared storage");
  expect(read).not.toHaveBeenCalled();
});

it("reuses checkpoint quotes through a complete client read", async () => {
  mocks.fetch.mockImplementationOnce(restricted).mockImplementation(single);
  const step = vi.fn(
    ({ data }: { data: typeof query & { continuation?: string } }) =>
      request(() =>
        runPriceRead("overview", query, data.continuation, async () => {
          if (!data.continuation)
            for (let i = 0; i < 248; i++) consumeProviderAttempt();
          const rates = await Promise.all([usd(day), usd(addUtcDays(day, 1))]);
          return rates.map((r) => r.rate?.toString());
        }),
      ),
  );
  expect(await completeRead(step)({ data: query })).toEqual(["0.925", "0.925"]);
  expect(step).toHaveBeenCalledTimes(2);
  expect(mocks.fetch).toHaveBeenCalledTimes(3);
});
