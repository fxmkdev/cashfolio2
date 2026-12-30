import type { Money } from "../../shared/money";
export type CurrencyLayerHistoricalResponse = {
  success: boolean;
  quotes?: Record<string, number>;
  error?: { code?: number; info?: string };
};

export type CoinLayerHistoricalResponse = {
  success: boolean;
  rates?: Record<string, number>;
  error?: { code?: number; info?: string };
};

export type MarketstackEodResponse = {
  pagination?: unknown;
  data?: Array<{
    symbol?: string;
    date?: string;
    price_currency?: string;
    close?: number;
    currency?: string;
    exchange_currency?: string;
    exchange?: unknown;
  }>;
  error?: { code?: string | number; message?: string; info?: string };
};

export type ValuationMiss = "noData" | "unavailable";

export type CachedRateResult = {
  rate: number;
  timestamp: number;
};

export type ValuationRateSource =
  "identity" | "timeSeries" | "covered" | "fallback" | "provider" | "missing";

export type ValuationRateLookupResult = {
  rate: number | null;
  source: ValuationRateSource;
};

export type BacktrackedRateFallbackCacheEntry = {
  kind: "rate";
  rate: number;
  sourceTimestamp: number;
};

export type BacktrackedNoDataFallbackCacheEntry = {
  kind: "noData";
};

export type BacktrackedFallbackCacheEntry =
  BacktrackedRateFallbackCacheEntry | BacktrackedNoDataFallbackCacheEntry;

export const NO_DATA_FETCH_RESULT = Symbol("valuation-no-data-fetch-result");

export type NoDataFetchResult = typeof NO_DATA_FETCH_RESULT;
export type FetchRateResult = number | null | NoDataFetchResult;

export type DecimalValuationRateLookupResult = {
  rate: Money | null;
  source: ValuationRateSource;
};
