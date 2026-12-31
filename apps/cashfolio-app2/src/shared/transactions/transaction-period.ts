import {
  multiYearPeriod,
  resolveMultiYearRange,
} from "../reporting/multi-year-period";
import { toUtcPlainDate } from "../temporal-adapters";
import {
  formatMonthPeriodValue,
  getExplicitPeriodDateRange,
  parseExplicitPeriodSelection,
  resolveRollingEnd,
  type ExplicitPeriodSelection,
} from "../reporting/period";

// Direct links reach the data loaders before the picker can correct the URL.
export function resolveBookingPeriodRange(
  period: ExplicitPeriodSelection,
  bookStart: Date | undefined,
  today: Date,
) {
  const selection =
    period.granularity === "rolling"
      ? resolveRollingEnd(period, today, bookStart)
      : period;
  return getExplicitPeriodDateRange(selection, bookStart, today);
}

export type BookingPeriodBounds = {
  minBookingDate: string;
  currentDate: string;
};

export function getBookingPeriodValue(args: {
  date: Date;
  currentPeriodValue?: string;
  periodBounds?: BookingPeriodBounds;
}): string {
  const currentPeriod = args.currentPeriodValue
    ? parseExplicitPeriodSelection(args.currentPeriodValue)
    : null;
  const bookStart =
    args.periodBounds && new Date(args.periodBounds.minBookingDate);
  if (currentPeriod?.granularity === "multi-year") {
    const today = args.periodBounds
      ? new Date(args.periodBounds.currentDate)
      : new Date();
    if ("lifetime" in currentPeriod || "rangeUnit" in currentPeriod) {
      const { from, toExclusive } = getExplicitPeriodDateRange(
        currentPeriod,
        bookStart,
        today,
      );
      if (args.date >= from && args.date < toExclusive)
        return currentPeriod.value;
    } else {
      const { from, toExclusive, year } = resolveMultiYearRange(
        currentPeriod,
        today,
        bookStart,
      );
      if (args.date >= from && args.date < toExclusive)
        return multiYearPeriod(currentPeriod.requestedYears, year).value;
    }
  }
  if (currentPeriod?.granularity === "rolling") {
    const { from, toExclusive } = getExplicitPeriodDateRange(
      currentPeriod,
      bookStart,
    );
    if (args.date >= from && args.date < toExclusive)
      return currentPeriod.value;
  }
  if (currentPeriod?.granularity === "year") {
    return String(toUtcPlainDate(args.date).year).padStart(4, "0");
  }

  return formatMonthPeriodValue(
    toUtcPlainDate(args.date).year,
    toUtcPlainDate(args.date).month - 1,
  );
}

export function getLatestBookingDate(
  bookings: { date: string | Date }[],
): Date | null {
  let latestDate: Date | null = null;

  for (const booking of bookings) {
    const date =
      booking.date instanceof Date ? booking.date : new Date(booking.date);
    if (isNaN(date.getTime())) {
      continue;
    }
    if (!latestDate || date > latestDate) {
      latestDate = date;
    }
  }

  return latestDate;
}
