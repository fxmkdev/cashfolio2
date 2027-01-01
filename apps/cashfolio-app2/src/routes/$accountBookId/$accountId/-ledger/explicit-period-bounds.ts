import {
  calendarSpan,
  parseCalendarRange,
  rangeValue,
  startOfUnit,
} from "@/shared/reporting/calendar-range";
import { Temporal } from "@/shared/temporal";
import { toUtcPlainDate } from "@/shared/temporal-adapters";
import { formatMonthPeriodValue } from "@/shared/reporting/period";
import {
  fromMonthIndex,
  toMonthIndex,
  getYearBounds,
} from "@/shared/reporting/period-selector-model";
import type { parseLedgerExplicitPeriod } from "./page-types";

function clampLedgerRange(
  value: string,
  minBookingDate: Date | null,
  maxDate: Date,
) {
  const range = parseCalendarRange(value);
  if (!range) return value;
  const { rangeUnit, from, to } = range;
  const max = toUtcPlainDate(maxDate);
  const opening = minBookingDate && toUtcPlainDate(minBookingDate);
  // A future book without scheduled bookings has no selectable destination yet.
  if (opening && Temporal.PlainDate.compare(opening, max) > 0) return value;
  const end = startOfUnit(max, rangeUnit).add({ [rangeUnit]: 1 });
  // Keep exact Dashboard dates and allow the full last selectable month or year.
  if (
    Temporal.PlainDate.compare(to, end) < 0 &&
    Temporal.PlainDate.compare(from, max) <= 0
  )
    return value;
  const { count } = calendarSpan(rangeUnit, from, to);
  const start = end.subtract({ [rangeUnit]: count });
  return rangeValue(
    rangeUnit,
    opening && Temporal.PlainDate.compare(start, opening) < 0 ? opening : start,
    end.subtract({ days: 1 }),
  );
}

export function clampLedgerExplicitPeriodToBounds(args: {
  selectedPeriod: NonNullable<ReturnType<typeof parseLedgerExplicitPeriod>>;
  minBookingDate: Date | null;
  maxDate: Date;
}): string {
  const { selectedPeriod, minBookingDate, maxDate } = args;
  if (selectedPeriod.granularity === "multi-year")
    return clampLedgerRange(selectedPeriod.value, minBookingDate, maxDate);
  const { minYear, maxYear } = getYearBounds({ minBookingDate, maxDate });
  const clampedYear = Math.min(Math.max(selectedPeriod.year, minYear), maxYear);

  if (selectedPeriod.granularity === "year") {
    return String(clampedYear).padStart(4, "0");
  }

  const minMonthIndex = minBookingDate
    ? toMonthIndex(
        minBookingDate.getUTCFullYear(),
        minBookingDate.getUTCMonth(),
      )
    : toMonthIndex(maxDate.getUTCFullYear(), maxDate.getUTCMonth());
  const maxMonthIndex = toMonthIndex(
    maxDate.getUTCFullYear(),
    maxDate.getUTCMonth(),
  );
  const selectedMonthIndex = toMonthIndex(
    selectedPeriod.year,
    selectedPeriod.month ?? maxDate.getUTCMonth(),
  );
  const { year, month } = fromMonthIndex(
    Math.min(Math.max(selectedMonthIndex, minMonthIndex), maxMonthIndex),
  );
  return formatMonthPeriodValue(year, month);
}
