import { addUtcDays, getUtcDayRange } from "../../../shared/date";
import {
  HISTORICAL_DATA_AVAILABLE_AT_UTC_MINUTE,
  HISTORICAL_DATA_DAY_LAG,
} from "../../valuation/constants";
import { createValuationLookupContext } from "../../valuation/lookup-context";
import { BOOK_CACHE_TTL_SECONDS } from "../../book-cache/context.server";

// Redis can retain historical points across UTC days. Browser snapshots
// include the current period and must stop at the next calendar change.
export function historyDeadlines(now: Date, capturedPublication?: string) {
  const { start, endExclusive } = getUtcDayRange(now);
  const cutoff =
    start.getTime() + HISTORICAL_DATA_AVAILABLE_AT_UTC_MINUTE * 60_000;
  const publication = createValuationLookupContext(now).latestFetchableDate;
  let metricExpiry =
    now.getTime() < cutoff
      ? cutoff
      : now.getTime() + BOOK_CACHE_TTL_SECONDS * 1000;
  // An annual step pins all years to one publication. A delayed year
  // cannot borrow a new lifetime after the next close becomes available.
  if (capturedPublication) {
    const captured = Date.parse(capturedPublication);
    const next = addUtcDays(new Date(captured), HISTORICAL_DATA_DAY_LAG + 1);
    metricExpiry =
      captured !== publication.getTime()
        ? 0
        : Math.min(
            metricExpiry,
            next.getTime() + HISTORICAL_DATA_AVAILABLE_AT_UTC_MINUTE * 60_000,
          );
  }
  return {
    publication: publication.getTime(),
    metricExpiry,
    browserExpiry: Math.min(
      metricExpiry,
      endExclusive.getTime(),
      now.getTime() + 15 * 60_000,
    ),
  };
}
