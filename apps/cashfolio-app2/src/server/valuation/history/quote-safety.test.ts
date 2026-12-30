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
    expect(redis.hmGet).toHaveBeenCalled();
    for (const [key, fields] of redis.hmGet.mock.calls) {
      expect(key).toBe(archive);
      expect(fields.length).toBeLessThanOrEqual(1024);
    }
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
  expect(await getCachedRate(archive, date.getTime())).toEqual({
    rate: 88,
    timestamp: date.getTime(),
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

it("does not publish any quote after the atomic expiring write fails", async () => {
  const date = new Date("2014-11-28");
  const point = { ...valid, date: "2014-11-28", close: 51.5 };
  redis.hSetEx.mockRejectedValueOnce(new Error("HSETEX unavailable"));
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

it("publishes bounded quotes even while the first writer is waiting to set the series deadline", async () => {
  const timestamp = Date.parse("2014-11-28");
  const observed = deferred();
  const resume = deferred();
  const expire = redis.expire.getMockImplementation()!;
  redis.expire.mockImplementationOnce(async (...args) => {
    observed.resolve();
    await resume.promise;
    return expire(...args);
  });
  const pending = storeCachedRate(archive, timestamp, 51.5);
  await observed.promise;
  expect(await getCachedRate(archive, timestamp)).toEqual({
    rate: 51.5,
    timestamp,
  });
  await storeCachedRate(archive, Date.parse("2010-01-01"), 13);
  vi.setSystemTime(Date.now() + 3_600_000);
  resume.resolve();
  await pending;
  expect(await redis.pTTL(archive)).toBe(82_800_000);
  for (const through of [timestamp, Date.parse("2015-01-01")]) {
    expect(await getCachedRate(archive, through)).toEqual({
      rate: 51.5,
      timestamp,
    });
  }
});

it("expires the sample itself after a failed series cap and cannot revive it with a later write", async () => {
  const older = Date.parse("1999-01-01");
  const newer = Date.parse("2014-11-28");
  redis.expire.mockRejectedValueOnce(new Error("EXPIRE unavailable"));
  await expect(storeCachedRate(archive, older, 11)).rejects.toThrow("EXPIRE");
  expect(await redis.pTTL(archive)).toBe(-1);
  expect(await getCachedRate(archive, older)).toEqual({
    rate: 11,
    timestamp: older,
  });
  vi.setSystemTime(Date.now() + 3_600_000);
  await storeCachedRate(archive, newer, 13);
  expect(await getCachedRate(archive, newer - 86_400_000)).toEqual({
    rate: 11,
    timestamp: older,
  });
  vi.setSystemTime(Date.now() + 23 * 3_600_000);
  expect(await getCachedRate(archive, older)).toBeNull();
  expect(await getCachedRate(archive, newer - 86_400_000)).toBeNull();
  expect(await getCachedRate(archive, newer)).toEqual({
    rate: 13,
    timestamp: newer,
  });
});

it("skips empty blocks and excludes future samples on both sides of the Unix epoch", async () => {
  for (const [date, rate] of [
    ["1899-12-31", 11],
    ["1969-12-31", 17],
    ["1970-01-02", 31],
  ] as const)
    await storeCachedRate(archive, Date.parse(date), rate);
  for (const [date, source, rate] of [
    ["1969-12-30", "1899-12-31", 11],
    ["1970-01-01", "1969-12-31", 17],
    ["2015-12-31", "1970-01-02", 31],
  ] as const)
    expect(await getCachedRate(archive, Date.parse(date))).toEqual({
      rate,
      timestamp: Date.parse(source),
    });
  expect(await getCachedRate(archive, Date.parse("1899-12-30"))).toBeNull();
});
