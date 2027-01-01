import { formatMonthPeriodValue } from "@/shared/reporting/period";
import {
  getYearBounds,
  getMonthBoundsForYear,
} from "@/shared/reporting/period-selector-model";
import type { parseTransactionsExplicitPeriod } from "./-page-types";

export function clampTransactionsExplicitPeriodToBounds(args: {
  selectedPeriod: NonNullable<
    ReturnType<typeof parseTransactionsExplicitPeriod>
  >;
  minBookingDate: Date | null;
  maxDate: Date;
}): string {
  const { selectedPeriod, minBookingDate, maxDate } = args;
  // Transaction links retain the exact calendar range from the source.
  if (selectedPeriod.granularity === "multi-year") return selectedPeriod.value;
  const { minYear, maxYear } = getYearBounds({ minBookingDate, maxDate });
  const clampedYear = Math.min(Math.max(selectedPeriod.year, minYear), maxYear);

  if (selectedPeriod.granularity === "year") {
    return String(clampedYear).padStart(4, "0");
  }

  const { minMonth, maxMonth } = getMonthBoundsForYear({
    year: clampedYear,
    minBookingDate,
    maxDate,
  });
  const clampedMonth = Math.min(
    Math.max(selectedPeriod.month ?? maxMonth, minMonth),
    maxMonth,
  );

  return formatMonthPeriodValue(clampedYear, clampedMonth);
}
