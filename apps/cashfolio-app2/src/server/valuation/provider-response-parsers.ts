import { toDayString } from "./date-utils";
import type { FetchRateResult, MarketstackEodResponse } from "./types";
import { NO_DATA_FETCH_RESULT } from "./types";

export function isNoDataProviderError(error?: {
  code?: number;
  info?: string;
}): boolean {
  const errorCode = error?.code;
  const errorInfo = error?.info?.toLowerCase();
  return (
    errorCode === 106 ||
    (typeof errorInfo === "string" &&
      (errorInfo.includes("no results") ||
        errorInfo.includes("did not return any results") ||
        errorInfo.includes("no data")))
  );
}

function toNormalizedCurrencyCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase();
  return normalized.length > 0 ? normalized : null;
}

function getMarketstackQuoteCurrency(point: {
  currency?: string;
  exchange_currency?: string;
  exchange?: unknown;
}): string | null {
  const directCurrency =
    toNormalizedCurrencyCode(point.currency) ??
    toNormalizedCurrencyCode(point.exchange_currency);
  if (directCurrency) return directCurrency;

  if (point.exchange && typeof point.exchange === "object") {
    const exchange = point.exchange as Record<string, unknown>;
    return (
      toNormalizedCurrencyCode(exchange.currency) ??
      toNormalizedCurrencyCode(exchange.exchange_currency) ??
      toNormalizedCurrencyCode(exchange.quote_currency) ??
      toNormalizedCurrencyCode(exchange.currency_code)
    );
  }

  return null;
}

type StockPoint = NonNullable<MarketstackEodResponse["data"]>[number];

function matchingClose(
  point: StockPoint,
  symbol: string,
  tradeCurrency: string,
  date: string,
) {
  if (
    point.symbol !== symbol ||
    typeof point.date !== "string" ||
    point.date.slice(0, 10) !== date ||
    !Number.isFinite(Date.parse(point.date))
  )
    return null;

  const quoteCurrency = toNormalizedCurrencyCode(point.price_currency);
  const legacy = getMarketstackQuoteCurrency(point);
  if (
    (point.price_currency != null && !quoteCurrency) ||
    (quoteCurrency && quoteCurrency !== tradeCurrency) ||
    (legacy && legacy !== tradeCurrency)
  ) {
    console.warn(
      "Marketstack security quote currency mismatch; ignoring security price point.",
      { symbol, tradeCurrency, quoteCurrency: quoteCurrency ?? legacy, date },
    );
    return null;
  }

  const price = point.close;
  if (typeof price !== "number" || !Number.isFinite(price)) return null;
  if (price <= 0) {
    console.warn(
      "Marketstack security close price is non-positive; treating as missing data.",
      { symbol, tradeCurrency, closePrice: price, date },
    );
    return null;
  }
  return price;
}

export function parseMarketstackEodResponse(args: {
  response: MarketstackEodResponse;
  symbol: string;
  tradeCurrency: string;
  date: Date;
}): FetchRateResult {
  const { response, symbol, tradeCurrency, date } = args;
  if (response.error) {
    const { message, code } = response.error;
    if (
      code === 106 ||
      code === "no_data_found" ||
      (message && /no data|no result|did not return any results/i.test(message))
    )
      return NO_DATA_FETCH_RESULT;
    throw new Error(
      `Marketstack request failed: ${message ?? code ?? "unknown error"}`,
    );
  }
  if (!Array.isArray(response.data))
    throw new Error("Invalid Marketstack day response.");
  const day = toDayString(date);
  let result: number | null = null;
  for (const point of response.data) {
    const price = matchingClose(point, symbol, tradeCurrency, day);
    if (price === null) continue;
    if (result !== null) throw new Error("Duplicate stock history point.");
    result = price;
  }
  return result;
}
