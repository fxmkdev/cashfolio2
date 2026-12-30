import { toDayString } from "./date-utils";
import type { FetchRateResult, MarketstackEodResponse } from "./types";
import { NO_DATA_FETCH_RESULT } from "./types";

export function isNoDataProviderError(error?: {
  code?: number | string;
  info?: string;
}): boolean {
  const errorCode = error?.code;
  const errorInfo = error?.info?.toLowerCase();
  return (
    errorCode === 106 ||
    errorCode === "no_data_found" ||
    (typeof errorInfo === "string" &&
      (errorInfo.includes("no result") ||
        errorInfo.includes("did not return any results") ||
        errorInfo.includes("no data")))
  );
}

type StockPoint = NonNullable<MarketstackEodResponse["data"]>[number];

// Legacy replies can omit currency. Every supplied unit must agree. Lowercase
// currency codes are conventional, but mixed case can denote a minor unit.
function matchesUnit(point: StockPoint, tradeCurrency: string) {
  const exchange =
    point.exchange && typeof point.exchange === "object"
      ? (point.exchange as Record<string, unknown>)
      : undefined;
  return [
    point.price_currency,
    point.currency,
    point.exchange_currency,
    exchange?.currency,
    exchange?.exchange_currency,
    exchange?.quote_currency,
    exchange?.currency_code,
  ].every((value) => {
    if (value == null) return true;
    if (typeof value !== "string") return false;
    const unit = value.trim();
    return (
      (/^[a-z]{3}$/.test(unit) ? unit.toUpperCase() : unit) === tradeCurrency
    );
  });
}

export function marketstackPageTotal(
  pagination: unknown,
  count: number,
  offset: number,
) {
  if (
    !pagination ||
    typeof pagination !== "object" ||
    !("offset" in pagination) ||
    pagination.offset !== offset ||
    !("count" in pagination) ||
    pagination.count !== count ||
    !("total" in pagination) ||
    typeof pagination.total !== "number" ||
    !Number.isSafeInteger(pagination.total) ||
    pagination.total < offset + count ||
    ("limit" in pagination &&
      (typeof pagination.limit !== "number" ||
        !Number.isSafeInteger(pagination.limit) ||
        pagination.limit < count))
  )
    throw new Error("Invalid Marketstack pagination.");
  return pagination.total;
}

/** A single probe is budgeted for one response. Never use a partial page
 * as either a positive quote or proof of absence. */
export function validateMarketstackDayPage(pagination: unknown, count: number) {
  if (
    pagination !== undefined &&
    marketstackPageTotal(pagination, count, 0) !== count
  )
    throw new Error("Incomplete Marketstack day pagination.");
}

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

  if (!matchesUnit(point, tradeCurrency)) {
    console.warn(
      "Marketstack security quote currency mismatch; ignoring security price point.",
      { symbol, tradeCurrency, date },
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
  validateMarketstackDayPage(response.pagination, response.data?.length ?? 0);
  if (response.error) {
    if (response.data?.length)
      throw new Error("Conflicting Marketstack day response.");
    const { message, code } = response.error;
    if (isNoDataProviderError({ code, info: message ?? response.error.info }))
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
