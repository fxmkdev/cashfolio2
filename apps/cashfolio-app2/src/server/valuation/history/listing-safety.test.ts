import { expect, it, vi } from "vitest";
import {
  request,
  mocks,
  values,
  redis,
  query,
  restricted,
  runPriceRead,
} from "./work.test-support";
import { toMoney } from "../../../shared/money";
import { getSecurityRedisSeriesKey } from "../keys";
import { getSecurityToCurrencyExchangeRateDetails } from "../rate-lookups.server";
import { fetchHistory } from "./provider.server";
import { parseMarketstackEodResponse } from "../provider-response-parsers";

const symbol = "ABC";
const date = "2026-01-02";
const key = getSecurityRedisSeriesKey(symbol, "GBP");
const day = new Date(date);
const pence = { symbol, date, price_currency: "GBp", close: 150 };
const other = { ...pence, price_currency: "CHF", close: 90 };
const pound = { ...pence, price_currency: "GBP", close: 1.52 };
const previous = {
  ...pound,
  price_currency: "gbp",
  date: "2026-01-01",
  close: 1.49,
};
const lookup = () =>
  getSecurityToCurrencyExchangeRateDetails({
    symbol,
    tradeCurrency: "GBP",
    targetCurrency: "GBP",
    date: day,
  });
const report = () =>
  request(() => runPriceRead("gain", query, undefined, lookup));
function page(data: unknown[], total = data.length, offset = 0) {
  return Response.json({
    pagination: { offset, total, count: data.length },
    data,
  });
}
const range = () => page([other, pence, previous]);

it.each([restricted, range])(
  "never stores pence in the pound series on plan %#",
  async (first) => {
    mocks.fetch
      .mockImplementationOnce(first)
      .mockResolvedValueOnce(page([other, pence]));
    if (first === restricted)
      mocks.fetch.mockResolvedValueOnce(page([previous]));
    expect(await report()).toEqual({
      rate: toMoney("1.49"),
      source: "provider",
    });
    expect(redis.ts.add.mock.calls).toEqual([
      [key, Date.parse(previous.date), 1.49, expect.anything()],
    ]);
    expect([...values.values()].join(" ")).not.toContain('"rate":150');
  },
);

it.each([restricted, range])(
  "accepts a sole compatible listing among minor units on plan %#",
  async (first) => {
    mocks.fetch.mockImplementationOnce(
      first === restricted ? restricted : () => page([other, pence, pound]),
    );
    if (first === restricted)
      mocks.fetch.mockResolvedValueOnce(page([other, pence, pound]));
    expect(await report()).toEqual({
      rate: toMoney("1.52"),
      source: "provider",
    });
    expect(redis.ts.add.mock.calls).toEqual([
      [key, day.getTime(), 1.52, expect.anything()],
    ]);
  },
);

it.each([
  { currency: "GBp" },
  { exchange_currency: "GBp" },
  { exchange: { quote_currency: "GBp" } },
])("rejects conflicting legacy units %#", (metadata) => {
  expect(
    parseMarketstackEodResponse({
      response: { data: [{ ...pound, ...metadata }] },
      symbol,
      tradeCurrency: "GBP",
      date: day,
    }),
  ).toBeNull();
});

it.each([restricted, range])(
  "rejects partial day pages before selecting a listing or backtracking on plan %#",
  async (first) => {
    for (const candidate of [pound, pence]) {
      values.clear();
      vi.stubEnv(
        "MARKETSTACK_API_KEY",
        "day-test-" + candidate.price_currency + "-" + first.name,
      );
      mocks.fetch.mockReset();
      // An unseen GBP row could be either the only match or a duplicate.
      mocks.fetch
        .mockImplementationOnce(first)
        .mockResolvedValueOnce(page([other, candidate], 3))
        .mockResolvedValueOnce(page([pound], 3, 2));
      await expect(report()).rejects.toThrow("pagination");
      expect(redis.ts.add).not.toHaveBeenCalled();
      expect(
        [...values.keys()].some(
          (k) => k.includes("fallback") || k.includes("miss-cooldown"),
        ),
      ).toBe(false);
      expect(mocks.fetch).toHaveBeenCalledTimes(2);
    }
  },
);

it.each([
  { offset: 1, count: 1, total: 1 },
  { offset: 0, count: 0, total: 1 },
  { offset: 0, count: 1, total: 1, limit: 0 },
  null,
])("rejects malformed ordinary day pagination %#", (pagination) => {
  expect(() =>
    parseMarketstackEodResponse({
      response: { pagination, data: [pound] },
      symbol,
      tradeCurrency: "GBP",
      date: day,
    }),
  ).toThrow("pagination");
});

const groupedDay = () =>
  fetchHistory({
    series: [{ provider: "MARKETSTACK", code: symbol, key, currency: "GBP" }],
    mode: "day",
    from: date,
    to: date,
  });
it("checks the last grouped day page for a sole match or duplicate", async () => {
  mocks.fetch
    .mockResolvedValueOnce(page([other, pence], 3))
    .mockResolvedValueOnce(page([pound], 3, 2));
  expect((await groupedDay()).points[key]).toEqual([{ date, value: 1.52 }]);
  mocks.fetch
    .mockResolvedValueOnce(page([other, pound], 3))
    .mockResolvedValueOnce(page([pound], 3, 2));
  await expect(groupedDay()).rejects.toThrow("Duplicate");
});
it("rejects a grouped day page with missing pagination after an advertised continuation", async () => {
  mocks.fetch
    .mockResolvedValueOnce(page([other, pound], 3))
    .mockResolvedValueOnce(Response.json({ data: [other] }));
  await expect(groupedDay()).rejects.toThrow("pagination");
});

it("rejects contradictory day pagination before accepting a no-data error", async () => {
  const body = {
    error: { code: "no_data_found" },
    pagination: { offset: 0, count: 0, total: 1 },
  };
  mocks.fetch.mockResolvedValueOnce(Response.json(body));
  await expect(groupedDay()).rejects.toThrow("pagination");
  expect(() =>
    parseMarketstackEodResponse({
      response: body,
      symbol,
      tradeCurrency: "GBP",
      date: day,
    }),
  ).toThrow("pagination");
});
it("recognizes a provider no-data code on a grouped stock probe without a message", async () => {
  mocks.fetch.mockResolvedValueOnce(
    Response.json({ error: { code: "no_data_found" } }),
  );
  expect(await groupedDay()).toMatchObject({
    points: { [key]: [] },
    complete: true,
    noData: false,
  });
});
