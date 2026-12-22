import { getUtcDayRange } from "../../../shared/date";
import { HISTORICAL_DATA_AVAILABLE_AT_UTC_MINUTE } from "../../valuation/constants";
import { createValuationLookupContext } from "../../valuation/lookup-context";
import { PERIOD_CACHE_TTL_SECONDS } from "../cache/period-cache.server";

// Redis can retain historical points across UTC days. Browser snapshots
// include the current period and must stop at the next calendar change.
export function historyDeadlines(now: Date) {
  const { start, endExclusive } = getUtcDayRange(now);
  const cutoff =
    start.getTime() + HISTORICAL_DATA_AVAILABLE_AT_UTC_MINUTE * 60_000;
  const metricExpiry =
    now.getTime() < cutoff
      ? cutoff
      : now.getTime() + PERIOD_CACHE_TTL_SECONDS * 1000;
  return {
    publication:
      createValuationLookupContext(now).latestFetchableDate.getTime(),
    metricExpiry,
    browserExpiry: Math.min(
      metricExpiry,
      endExclusive.getTime(),
      now.getTime() + 15 * 60_000,
    ),
  };
}
