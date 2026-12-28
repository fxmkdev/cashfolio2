import { beforeEach, expect, it, vi } from "vitest";
import { toMoney } from "../../shared/money";
import { createBalanceRateLookups } from "./balance-rates.server";

const rates = vi.hoisted(() => ({
  getCurrencyExchangeRate: vi.fn(),
  getCryptocurrencyToCurrencyExchangeRate: vi.fn(),
  getSecurityToCurrencyExchangeRate: vi.fn(),
}));

vi.mock("./rate-lookups.server", () => rates);

const date = new Date("2026-02-10T12:00:00Z");
beforeEach(() => {
  vi.resetAllMocks();
});

it("shares the USD leg and preserves exact currency products within one request", async () => {
  rates.getCurrencyExchangeRate.mockImplementation(({ sourceCurrency }) =>
    Promise.resolve(
      toMoney(sourceCurrency === "USD" ? "0.9" : "1.000000000000001"),
    ),
  );
  const { getCurrencyToReferenceRate } = createBalanceRateLookups("CHF", date);
  const values = await Promise.all(
    ["EUR", "USD", "EUR"].map(getCurrencyToReferenceRate),
  );
  expect(values.map((value) => value?.toString())).toEqual([
    "0.9000000000000009",
    "0.9",
    "0.9000000000000009",
  ]);
  expect(rates.getCurrencyExchangeRate.mock.calls).toEqual([
    [{ sourceCurrency: "USD", targetCurrency: "CHF", date }],
    [{ sourceCurrency: "EUR", targetCurrency: "USD", date }],
  ]);

  rates.getCurrencyExchangeRate.mockResolvedValueOnce(null);
  const next = createBalanceRateLookups("CHF", date);
  expect(await next.getCurrencyToReferenceRate("EUR")).toBeNull();
});

it("isolates securities by trade currency and reuses missing rates", async () => {
  const lookup = createBalanceRateLookups("USD", date);
  rates.getSecurityToCurrencyExchangeRate
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce(toMoney(12));
  rates.getCryptocurrencyToCurrencyExchangeRate.mockResolvedValue(null);
  const values = await Promise.all([
    lookup.getSecurityToReferenceRate("ABC", "USD"),
    lookup.getSecurityToReferenceRate("ABC", "CHF"),
    lookup.getSecurityToReferenceRate("ABC", "USD"),
    lookup.getCryptocurrencyToReferenceRate("ABC"),
    lookup.getCryptocurrencyToReferenceRate("ABC"),
  ]);
  expect(values).toEqual([null, toMoney(12), null, null, null]);
  expect(rates.getSecurityToCurrencyExchangeRate).toHaveBeenCalledTimes(2);
  expect(rates.getCryptocurrencyToCurrencyExchangeRate).toHaveBeenCalledTimes(
    1,
  );
});
