import {
  resolveRollingEnd,
  isSupportedPeriodValue,
  normalizePeriodValue,
} from "./period";

export type PeriodSearch = {
  period?: string;
};

export function isPeriodSearchValue(value: unknown): value is string {
  return isSupportedPeriodValue(value);
}

export function parsePeriodSearch(
  search: Record<string, unknown>,
): PeriodSearch {
  // The router decodes an unquoted year in a bookmark (e.g. ?period=2025) as a number.
  const period =
    typeof search.period === "number" ? String(search.period) : search.period;
  return {
    period: isPeriodSearchValue(period)
      ? normalizePeriodValue(period)
      : undefined,
  };
}

export function getPeriodValue(
  search: PeriodSearch,
  today = new Date(),
): string {
  return search.period ?? resolveRollingEnd(null, today).value;
}
