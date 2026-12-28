import { toMoney, type Money, moneyMultiply } from "../../shared/money";
import {
  getCryptocurrencyToCurrencyExchangeRate,
  getCurrencyExchangeRate,
  getSecurityToCurrencyExchangeRate,
} from "./rate-lookups.server";

function createRateCache() {
  const rates = new Map<string, Promise<Money | null>>();
  return function lookup(key: string, load: () => Promise<Money | null>) {
    const existing = rates.get(key);
    if (existing) return existing;
    const pending = load();
    rates.set(key, pending);
    return pending;
  };
}

// Account balances share the USD leg across source currencies for one day.
export function createBalanceRateLookups(
  referenceCurrency: string,
  date: Date,
) {
  const lookup = createRateCache();
  const usdToReference = () =>
    lookup("currency:USD", () =>
      referenceCurrency === "USD"
        ? Promise.resolve(toMoney(1))
        : getCurrencyExchangeRate({
            sourceCurrency: "USD",
            targetCurrency: referenceCurrency,
            date,
          }),
    );

  return {
    getCurrencyToReferenceRate(sourceCurrency: string) {
      if (sourceCurrency === "USD") return usdToReference();
      return lookup(`currency:${sourceCurrency}`, async () => {
        const [target, source] = await Promise.all([
          usdToReference(),
          getCurrencyExchangeRate({
            sourceCurrency,
            targetCurrency: "USD",
            date,
          }),
        ]);
        return target == null || source == null
          ? null
          : moneyMultiply(source, target);
      });
    },
    getCryptocurrencyToReferenceRate(cryptocurrency: string) {
      return lookup(`crypto:${cryptocurrency}`, () =>
        getCryptocurrencyToCurrencyExchangeRate({
          cryptocurrency,
          targetCurrency: referenceCurrency,
          date,
        }),
      );
    },
    getSecurityToReferenceRate(symbol: string, tradeCurrency: string) {
      return lookup(
        `security:${symbol}:${tradeCurrency}:${referenceCurrency}`,
        () =>
          getSecurityToCurrencyExchangeRate({
            symbol,
            tradeCurrency,
            targetCurrency: referenceCurrency,
            date,
          }),
      );
    },
  };
}
