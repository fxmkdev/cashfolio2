import { expect, it, vi } from "vitest";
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
    values.set(archive, "sample");
    redis.ts.range.mockResolvedValue([]);
    redis.ts.revRange.mockResolvedValue([
      { timestamp: Date.parse(previous), value: 71.75 },
    ]);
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
  values.set(archive, "sample");
  redis.ts.range.mockResolvedValue([
    { timestamp: date.getTime(), value: 71.75 },
  ]);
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
  redis.ts.add.mockImplementationOnce(async (key: string) =>
    values.set(key, "sample"),
  );
  redis.expire.mockRejectedValueOnce(new Error("EXPIRE unavailable"));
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
  expect(values.has(archive)).toBe(true);
  redis.pTTL.mockResolvedValueOnce(-1);
  redis.ts.range.mockResolvedValue([
    { timestamp: date.getTime(), value: 51.5 },
  ]);
  expect(await read(date)).toEqual({
    rate: toMoney("53.25"),
    source: "provider",
  });
  expect(redis.ts.range).not.toHaveBeenCalled();
  expect(values.has(archive)).toBe(false);
});
