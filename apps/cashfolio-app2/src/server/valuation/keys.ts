import { BASE_CURRENCY } from "./constants";

export function getCurrencyRedisSeriesKey(targetCurrency: string): string {
  return `valuation:currencylayer:${BASE_CURRENCY}:${targetCurrency}`;
}

export function getCurrencyBacktrackedFallbackCacheKey(
  targetCurrency: string,
  requestedTimestamp: number,
): string {
  return `valuation:currencylayer:fallback:${BASE_CURRENCY}:${targetCurrency}:${requestedTimestamp}`;
}

export function getCryptocurrencyRedisSeriesKey(
  cryptocurrency: string,
): string {
  return `valuation:coinlayer:${BASE_CURRENCY}:${cryptocurrency}`;
}

export function getCryptocurrencyBacktrackedFallbackCacheKey(
  cryptocurrency: string,
  requestedTimestamp: number,
): string {
  return `valuation:coinlayer:fallback:${BASE_CURRENCY}:${cryptocurrency}:${requestedTimestamp}`;
}

export function getSecurityRedisSeriesKey(
  symbol: string,
  tradeCurrency: string,
): string {
  return `valuation:marketstack:${symbol}:${tradeCurrency}`;
}

export function getSecurityBacktrackedFallbackCacheKey(
  symbol: string,
  tradeCurrency: string,
  requestedTimestamp: number,
): string {
  return `valuation:marketstack:fallback:${symbol}:${tradeCurrency}:${requestedTimestamp}`;
}

export function getMissedAttemptCooldownCacheKey(
  seriesKey: string,
  timestamp: number,
): string {
  // Legacy "1" markers cannot distinguish explicit no-data from a gap.
  return `valuation:miss-cooldown:v2:${seriesKey}:${timestamp}`;
}

export const ARCHIVE_PREFIX = "valuation:archive:v3:";
export const archiveSeriesKey = (key: string) => ARCHIVE_PREFIX + key;
