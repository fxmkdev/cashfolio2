import { expect, it, vi } from "vitest";
import {
  request,
  mocks,
  values,
  redis,
  query,
  stock,
  usd,
  restricted,
  runPriceRead,
} from "./work.test-support";
import { toMoney } from "../../../shared/money";
import {
  getCurrencyBacktrackedFallbackCacheKey,
  getCurrencyRedisSeriesKey,
  getCryptocurrencyRedisSeriesKey,
  getSecurityRedisSeriesKey,
  getMissedAttemptCooldownCacheKey,
} from "../keys";
import { storeMissedAttemptForSeriesTimestamp } from "../cache.server";
import { getCryptocurrencyToCurrencyExchangeRateDetails } from "../rate-lookups.server";

const date = new Date("2026-01-02");
const previous = Date.parse("2026-01-01");
const fxKey = getCurrencyRedisSeriesKey("CHF");
const cooldown = (key: string) =>
  getMissedAttemptCooldownCacheKey(key, date.getTime());
const noData = () =>
  Response.json({ success: false, error: { code: 106, info: "No results" } });
const crypto = (date: Date) =>
  getCryptocurrencyToCurrencyExchangeRateDetails({
    cryptocurrency: "BTC",
    targetCurrency: "USD",
    date,
  });

function previousQuote(key: string, value: number) {
  values.set(key, "sample");
  redis.ts.range.mockResolvedValue([]);
  redis.ts.revRange.mockResolvedValue([{ timestamp: previous, value }]);
}

it.each([
  { key: fxKey, lookup: usd, value: 0.9 },
  {
    key: getCryptocurrencyRedisSeriesKey("BTC"),
    lookup: crypto,
    value: 42001.25,
  },
])(
  "preserves explicit no-data across readers for $key",
  async ({ key, lookup, value }) => {
    for (const first of ["ordinary", "report"]) {
      for (const plan of ["range", "restricted"]) {
        values.clear();
        mocks.fetch.mockReset();
        previousQuote(key, value);
        const fiat = key === fxKey;
        vi.stubEnv(
          (fiat ? "CURRENCYLAYER" : "COINLAYER") + "_API_KEY",
          key + first + plan,
        );
        if (first === "report")
          mocks.fetch.mockImplementationOnce(
            plan === "restricted"
              ? restricted
              : () =>
                  Response.json({
                    success: true,
                    timeframe: true,
                    start_date: "2026-01-01",
                    end_date: "2026-01-02",
                    [fiat ? "quotes" : "rates"]: {
                      "2026-01-01": { [fiat ? "USDCHF" : "BTC"]: value },
                      "2026-01-02": {},
                    },
                  }),
          );
        mocks.fetch.mockImplementationOnce(noData);
        const ordinary = () => request(() => lookup(date));
        const report = () =>
          request(() =>
            runPriceRead("overview", query, undefined, () => lookup(date)),
          );
        const reads =
          first === "ordinary" ? [ordinary, report] : [report, ordinary];
        for (const read of [...reads, ...reads])
          expect(await read()).toEqual({ rate: null, source: "missing" });
        expect(values.get(cooldown(key))).toBe("noData");
        expect(mocks.fetch).toHaveBeenCalledTimes(first === "report" ? 2 : 1);
      }
    }
  },
);

it("does not let a stale rate fallback or a concurrent gap override explicit no-data", async () => {
  previousQuote(fxKey, 0.92);
  values.set(cooldown(fxKey), "noData");
  values.set(
    getCurrencyBacktrackedFallbackCacheKey("CHF", date.getTime()),
    JSON.stringify({ kind: "rate", rate: 0.92, sourceTimestamp: previous }),
  );
  await storeMissedAttemptForSeriesTimestamp({
    seriesKey: fxKey,
    timestamp: date.getTime(),
    kind: "unavailable",
    ttlSeconds: 3600,
  });
  expect(await request(() => usd(date))).toEqual({
    rate: null,
    source: "missing",
  });
  expect(mocks.fetch).not.toHaveBeenCalled();
});

it("rechecks an untyped legacy miss and keeps ordinary gaps backtrackable", async () => {
  previousQuote(fxKey, 0.934);
  values.set(`valuation:miss-cooldown:${fxKey}:${date.getTime()}`, "1");
  mocks.fetch.mockResolvedValueOnce(
    Response.json({ success: true, quotes: {} }),
  );
  expect(await request(() => usd(date))).toEqual({
    rate: toMoney("0.934"),
    source: "fallback",
  });
  expect(
    await request(() =>
      runPriceRead("overview", query, undefined, () => usd(date)),
    ),
  ).toEqual({ rate: toMoney("0.934"), source: "fallback" });
  expect(mocks.fetch).toHaveBeenCalledOnce();
});

it("keeps backtracking through explicit stock gaps across readers", async () => {
  previousQuote(getSecurityRedisSeriesKey("ABC", "USD"), 124.5);
  mocks.fetch.mockResolvedValueOnce(
    Response.json({ error: { code: "no_data_found" } }),
  );
  expect(await request(() => stock(date))).toEqual({
    rate: toMoney("124.5"),
    source: "fallback",
  });
  expect(
    await request(() =>
      runPriceRead("gain", query, undefined, () => stock(date)),
    ),
  ).toEqual({ rate: toMoney("124.5"), source: "fallback" });
  expect(mocks.fetch).toHaveBeenCalledOnce();
});

it.each(["ordinary", "report"])(
  "keeps pre-publication no-data on its probed date for %s",
  async (reader) => {
    vi.setSystemTime(new Date("2026-01-03T00:04:59Z"));
    const read = () =>
      request(() =>
        reader === "ordinary"
          ? usd(date)
          : runPriceRead("overview", query, undefined, () => usd(date)),
      );
    mocks.fetch.mockImplementationOnce(noData);
    if (reader === "report") mocks.fetch.mockImplementationOnce(restricted);
    mocks.fetch.mockResolvedValueOnce(
      Response.json({ success: true, quotes: { USDCHF: 0.987 } }),
    );
    expect(await read()).toEqual({ rate: null, source: "missing" });
    expect(values.has(cooldown(fxKey))).toBe(false);
    vi.setSystemTime(new Date("2026-01-03T00:05:00Z"));
    expect(await read()).toEqual({
      rate: toMoney("0.987"),
      source: "provider",
    });
  },
);
