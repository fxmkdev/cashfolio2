import { expect, it, vi } from "vitest";
import { deferred } from "../../test-support/deferred";
import { toMoney } from "../../../shared/money";
import { archiveSeriesKey, getSecurityRedisSeriesKey } from "../keys";
import { VALUATION_SERIES_RETENTION_MS } from "../constants";
import {
  request,
  mocks,
  values,
  redis,
  query,
  day,
  stock,
  restricted,
  runPriceRead,
} from "./work.test-support";
import { getCachedRate, storeCachedRate } from "../cache.server";
import { clearHistorySeries } from "./cache.server";

const symbol = "ABC";
const series = {
  key: getSecurityRedisSeriesKey(symbol, "USD"),
  provider: "MARKETSTACK",
  code: symbol,
  currency: "USD",
} as const;
const read = (date = day) =>
  request(() => runPriceRead("gain", query, undefined, () => stock(date)));
const other = { symbol, date: "2025-01-02", price_currency: "CHF", close: 90 };
const valid = {
  ...other,
  date: "2025-01-02T00:00:00+0000",
  price_currency: "USD",
  close: 110.75,
};
const range = () =>
  Response.json({
    data: [other],
    pagination: { offset: 0, total: 1, count: 1 },
  });

it.each([range, restricted])(
  "screens the day response after a rejected listing or restricted range %#",
  async (start) => {
    mocks.fetch.mockImplementationOnce(start).mockResolvedValueOnce(
      Response.json({
        data: [
          other,
          valid,
          { ...valid, symbol: "XYZ", close: 240 },
          { ...valid, date: "2025-01-03", close: 345 },
        ],
      }),
    );
    expect(await read()).toEqual({
      rate: toMoney("110.75"),
      source: "provider",
    });
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(redis.ts.add.mock.calls).toEqual([
      [series.key, day.getTime(), 110.75, expect.anything()],
    ]);
  },
);

it.each([range, restricted])(
  "backtracks mismatched listings without caching their closes %#",
  async (start) => {
    const unavailable = () =>
      Response.json({
        data: [other, { ...other, date: "2025-01-01" }],
        pagination: { offset: 0, total: 2, count: 2 },
      });
    mocks.fetch
      .mockImplementationOnce(start === range ? unavailable : restricted)
      .mockResolvedValueOnce(
        Response.json({
          data: [
            other,
            { ...valid, symbol: "XYZ" },
            { ...valid, date: "2024-01-02" },
            { close: 909 },
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          data: [{ ...valid, date: "2025-01-01", close: 51.25 }],
        }),
      );
    expect(await read()).toEqual({
      rate: toMoney("51.25"),
      source: "provider",
    });
    expect(redis.ts.add.mock.calls).toEqual([
      [series.key, Date.parse("2025-01-01"), 51.25, expect.anything()],
    ]);
  },
);

it.each([
  { error: { code: "invalid_access_key" } },
  { data: [valid, { ...valid, close: 777 }] },
])("fails ambiguous or erroneous day probes %#", async (body) => {
  mocks.fetch
    .mockImplementationOnce(restricted)
    .mockResolvedValueOnce(Response.json(body));
  await expect(read()).rejects.toThrow(/Marketstack request failed|Duplicate/);
  expect(redis.ts.add).not.toHaveBeenCalled();
  expect(
    [...values.keys()].some(
      (key) => key.includes("fallback") || key.includes("cooldown"),
    ),
  ).toBe(false);
});

const archive = archiveSeriesKey(series.key);
it.each([
  ["2014-11-28", "2015-01-01"],
  ["2015-11-28", "2016-01-06"],
])(
  "keeps the predecessor %s across a partition for %s",
  async (previous, requested) => {
    const date = new Date(requested);
    if (requested.startsWith("2016"))
      expect(date.getTime()).toBeGreaterThan(
        Date.parse("2026-01-02") - VALUATION_SERIES_RETENTION_MS,
      );
    await storeCachedRate(archive, Date.parse(previous), 71.75);
    mocks.fetch
      .mockImplementationOnce(restricted)
      .mockImplementation(() => Response.json({ data: [] }));
    expect(await read(date)).toEqual({
      rate: toMoney("71.75"),
      source: "fallback",
    });
    expect(redis.ts.revRange).toHaveBeenCalledExactlyOnceWith(
      archive,
      "-",
      date.getTime(),
      { COUNT: 1 },
    );
    expect(mocks.fetch).toHaveBeenCalledTimes(32);
  },
);

it("clears old exact prices together with the main series and coverage", async () => {
  const date = new Date("2014-11-28");
  await storeCachedRate(archive, date.getTime(), 71.75);
  expect(await read(date)).toEqual({
    rate: toMoney("71.75"),
    source: "timeSeries",
  });
  await clearHistorySeries(series);
  mocks.fetch
    .mockImplementationOnce(restricted)
    .mockResolvedValueOnce(
      Response.json({ data: [{ ...valid, date: "2014-11-28", close: 88 }] }),
    );
  expect(await read(date)).toEqual({ rate: toMoney(88), source: "provider" });
  expect(redis.ts.add).toHaveBeenCalledWith(archive, date.getTime(), 88, {
    ON_DUPLICATE: "LAST",
    RETENTION: 0,
  });
});

it("does not serve a December 30 fallback after the December 31 publication", async () => {
  vi.setSystemTime(new Date("2026-01-01T00:04:59Z"));
  const date = new Date("2025-12-31");
  mocks.fetch
    .mockImplementationOnce(restricted)
    .mockResolvedValueOnce(
      Response.json({ data: [{ ...valid, date: "2025-12-30", close: 41 }] }),
    )
    .mockResolvedValueOnce(
      Response.json({ data: [{ ...valid, date: "2025-12-31", close: 42 }] }),
    );
  expect(await read(date)).toEqual({ rate: toMoney(41), source: "provider" });
  vi.setSystemTime(new Date("2026-01-01T00:05:00Z"));
  expect(await read(date)).toEqual({ rate: toMoney(42), source: "provider" });
});

it("discards a persistent archive after TS.ADD succeeds but expiry fails", async () => {
  const date = new Date("2014-11-28");
  const point = { ...valid, date: "2014-11-28", close: 51.5 };
  redis.expire
    .mockResolvedValueOnce(0)
    .mockRejectedValueOnce(new Error("EXPIRE unavailable"));
  mocks.fetch
    .mockImplementationOnce(restricted)
    .mockResolvedValueOnce(Response.json({ data: [point] }))
    .mockResolvedValueOnce(
      Response.json({ data: [{ ...point, close: 53.25 }] }),
    );
  expect(await read(date)).toEqual({
    rate: toMoney("51.5"),
    source: "provider",
  });
  expect(await redis.pTTL(archive)).toBe(-1);
  expect(await getCachedRate(archive, date.getTime())).toBeNull();
  expect(await redis.pTTL(archive)).toBe(-2);
  expect(await read(date)).toEqual({
    rate: toMoney("53.25"),
    source: "provider",
  });
  expect(await getCachedRate(archive, date.getTime())).toEqual({
    rate: 53.25,
    timestamp: date.getTime(),
  });
});

it("keeps a concurrent writer's exact quote and predecessor after a delayed persistent TTL reply", async () => {
  const timestamp = Date.parse("2014-11-28");
  await redis.ts.add(archive, timestamp, 51.5);
  const observed = deferred();
  const resume = deferred();
  const pTTL = redis.pTTL.getMockImplementation()!;
  redis.pTTL.mockImplementationOnce(async (key: string) => {
    const ttl = await pTTL(key);
    observed.resolve();
    await resume.promise;
    return ttl;
  });
  const pending = getCachedRate(archive, timestamp);
  await observed.promise;
  expect(await redis.expire(archive, 86400, "NX")).toBe(1);
  resume.resolve();
  expect(await pending).toBeNull();
  expect(redis.expire).toHaveBeenCalledWith(archive, 0, "NX");
  expect(await redis.pTTL(archive)).toBe(86_400_000);
  for (const through of [timestamp, Date.parse("2015-01-01")]) {
    expect(await getCachedRate(archive, through)).toEqual({
      rate: 51.5,
      timestamp,
    });
  }
});

it("drops orphaned samples before writing and never renews a live archive", async () => {
  const older = Date.parse("2010-01-01");
  const newer = Date.parse("2014-11-28");
  await redis.ts.add(archive, older, 11);
  await storeCachedRate(archive, newer, 51.5);
  expect(await getCachedRate(archive, older)).toBeNull();
  vi.setSystemTime(Date.now() + 3_600_000);
  await storeCachedRate(archive, older, 13);
  expect(await redis.pTTL(archive)).toBe(82_800_000);
  expect(await getCachedRate(archive, older)).toEqual({
    rate: 13,
    timestamp: older,
  });
  expect(await getCachedRate(archive, newer)).toEqual({
    rate: 51.5,
    timestamp: newer,
  });
});

it.each([0, 86_400_001])(
  "rejects a quote with an invalid remaining lifetime of %i ms",
  async (ttl) => {
    const timestamp = Date.parse("2014-11-28");
    await storeCachedRate(archive, timestamp, 51.5);
    redis.pTTL.mockResolvedValueOnce(ttl);
    expect(await getCachedRate(archive, timestamp)).toBeNull();
  },
);
