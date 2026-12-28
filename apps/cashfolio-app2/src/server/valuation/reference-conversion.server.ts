import {
  toMoney,
  type Money,
  moneyMultiply,
  moneyIsZero,
} from "../../shared/money";
import { Unit } from "../../.prisma-client/enums";
import {
  getCryptocurrencyToCurrencyExchangeRateDetails,
  getCryptocurrencyToCurrencyExchangeRate,
  getCurrencyExchangeRateDetails,
  getCurrencyExchangeRate,
  getSecurityToCurrencyExchangeRateDetails,
  getSecurityToCurrencyExchangeRate,
} from "./rate-lookups.server";

import type {
  DecimalValuationRateLookupResult as ValuationRateLookupResult,
  ValuationRateSource,
} from "./types";

type RateLookupInput = {
  unit: Unit;
  currency: string | null;
  cryptocurrency: string | null;
  symbol: string | null;
  tradeCurrency: string | null;
  date: Date;
  referenceCurrency: string;
  exchangeRateByKey: Map<string, Promise<Money | null>>;
};

type RateLookupDetailsInput = Omit<RateLookupInput, "exchangeRateByKey"> & {
  exchangeRateByKey: Map<string, Promise<ValuationRateLookupResult>>;
  scheduleLookup?: ValuationLookupScheduler;
};

export type ValuationLookupScheduler = (
  lookup: () => Promise<ValuationRateLookupResult>,
) => Promise<ValuationRateLookupResult>;

const runLookup: ValuationLookupScheduler = (lookup) => lookup();

export type ReferenceConversionResult = {
  value: Money | null;
  source: ValuationRateSource;
};

const ONE_EXCHANGE_RATE_PROMISE: Promise<Money | null> = Promise.resolve(
  toMoney(1),
);
const ONE_EXCHANGE_RATE_DETAILS_PROMISE: Promise<ValuationRateLookupResult> =
  Promise.resolve({ rate: toMoney(1), source: "identity" });

function referenceLookup(args: Omit<RateLookupInput, "exchangeRateByKey">) {
  const { date, referenceCurrency: targetCurrency } = args;
  const suffix = `${targetCurrency}:${date.toISOString().slice(0, 10)}`;

  if (args.unit === Unit.CURRENCY) {
    if (!args.currency) return null;
    const sourceCurrency = args.currency.toUpperCase();
    if (sourceCurrency === targetCurrency) return "identity";
    const input = { sourceCurrency, targetCurrency, date };
    return {
      key: `currency:${sourceCurrency}:${suffix}`,
      rate: () => getCurrencyExchangeRate(input),
      details: () => getCurrencyExchangeRateDetails(input),
    };
  }
  if (args.unit === Unit.CRYPTOCURRENCY) {
    if (!args.cryptocurrency) return null;
    const cryptocurrency = args.cryptocurrency.toUpperCase();
    const input = { cryptocurrency, targetCurrency, date };
    return {
      key: `crypto:${cryptocurrency}:${suffix}`,
      rate: () => getCryptocurrencyToCurrencyExchangeRate(input),
      details: () => getCryptocurrencyToCurrencyExchangeRateDetails(input),
    };
  }
  if (!args.symbol || !args.tradeCurrency) return null;
  const symbol = args.symbol.toUpperCase();
  const tradeCurrency = args.tradeCurrency.toUpperCase();
  const input = { symbol, tradeCurrency, targetCurrency, date };
  return {
    key: `security:${symbol}:${tradeCurrency}:${suffix}`,
    rate: () => getSecurityToCurrencyExchangeRate(input),
    details: () => getSecurityToCurrencyExchangeRateDetails(input),
  };
}

export async function getUnitToReferenceExchangeRate(
  args: RateLookupInput,
): Promise<Money | null> {
  const lookup = referenceLookup(args);
  if (!lookup) return null;
  if (lookup === "identity") return toMoney(1);
  const existing = args.exchangeRateByKey.get(lookup.key);
  if (existing) return existing;
  const pending = lookup.rate();
  args.exchangeRateByKey.set(lookup.key, pending);
  return pending;
}

export async function getUnitToReferenceExchangeRateDetails(
  args: RateLookupDetailsInput,
): Promise<ValuationRateLookupResult> {
  const lookup = referenceLookup(args);
  if (!lookup) return { rate: null, source: "missing" };
  if (lookup === "identity") return { rate: toMoney(1), source: "identity" };
  const existing = args.exchangeRateByKey.get(lookup.key);
  if (existing) return existing;
  const scheduleLookup = args.scheduleLookup ?? runLookup;
  const pending = scheduleLookup(lookup.details);
  args.exchangeRateByKey.set(lookup.key, pending);
  return pending;
}

export async function convertBookingValueToReference(args: {
  value: Money;
  unit: Unit;
  currency: string | null;
  cryptocurrency: string | null;
  symbol: string | null;
  tradeCurrency: string | null;
  date: Date;
  referenceCurrency: string;
  exchangeRateByKey: Map<string, Promise<Money | null>>;
}): Promise<Money | null> {
  if (moneyIsZero(args.value)) {
    return toMoney(0);
  }

  const exchangeRatePromise =
    args.unit === Unit.CURRENCY &&
    args.currency?.toUpperCase() === args.referenceCurrency
      ? ONE_EXCHANGE_RATE_PROMISE
      : getUnitToReferenceExchangeRate({
          unit: args.unit,
          currency: args.currency,
          cryptocurrency: args.cryptocurrency,
          symbol: args.symbol,
          tradeCurrency: args.tradeCurrency,
          date: args.date,
          referenceCurrency: args.referenceCurrency,
          exchangeRateByKey: args.exchangeRateByKey,
        });

  const exchangeRate = await exchangeRatePromise;
  if (exchangeRate == null) {
    return null;
  }

  return moneyMultiply(args.value, exchangeRate);
}

export async function convertBookingValueToReferenceDetails(args: {
  value: Money;
  unit: Unit;
  currency: string | null;
  cryptocurrency: string | null;
  symbol: string | null;
  tradeCurrency: string | null;
  date: Date;
  referenceCurrency: string;
  exchangeRateByKey: Map<string, Promise<ValuationRateLookupResult>>;
  scheduleLookup?: ValuationLookupScheduler;
}): Promise<ReferenceConversionResult> {
  if (moneyIsZero(args.value)) {
    return { value: toMoney(0), source: "identity" };
  }

  const exchangeRatePromise =
    args.unit === Unit.CURRENCY &&
    args.currency?.toUpperCase() === args.referenceCurrency
      ? ONE_EXCHANGE_RATE_DETAILS_PROMISE
      : getUnitToReferenceExchangeRateDetails({
          unit: args.unit,
          currency: args.currency,
          cryptocurrency: args.cryptocurrency,
          symbol: args.symbol,
          tradeCurrency: args.tradeCurrency,
          date: args.date,
          referenceCurrency: args.referenceCurrency,
          exchangeRateByKey: args.exchangeRateByKey,
          scheduleLookup: args.scheduleLookup,
        });

  const exchangeRate = await exchangeRatePromise;
  if (exchangeRate.rate == null) {
    return { value: null, source: exchangeRate.source };
  }

  return {
    value: moneyMultiply(args.value, exchangeRate.rate),
    source: exchangeRate.source,
  };
}
