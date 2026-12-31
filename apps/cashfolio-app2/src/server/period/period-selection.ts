import {
  resolveCalendarRange,
  rangeLabel,
} from "../../shared/reporting/calendar-range";
import {
  resolveLifetimeRange,
  lifetimeLabel,
} from "../../shared/reporting/lifetime-period";
import {
  multiYearLabel,
  multiYearPeriod,
  parseMultiYearRequest,
  resolveMultiYearRange,
  type MultiYearCoverage,
} from "../../shared/reporting/multi-year-period";
import { completeReportMonths } from "../../shared/reporting/period-display";
import { Temporal } from "../../shared/temporal";
import {
  fromUtcPlainDate,
  toUtcPlainDate,
} from "../../shared/temporal-adapters";
import {
  DEFAULT_PERIOD_VALUE,
  formatMonthPeriodValue,
  formatMonthPeriodLabel,
  normalizePeriodValue,
  getExplicitPeriodDateRange,
  formatRollingPeriodLabel,
  parseRollingPeriod,
  resolveRollingEnd,
  type ExplicitPeriodSelection,
  parseExplicitMonthPeriod,
  parseExplicitYearPeriod,
  PERIOD_PRESET_LAST_MONTH,
  PERIOD_PRESET_LAST_YEAR,
  PERIOD_PRESET_MTD,
  PERIOD_PRESET_YTD,
  type PeriodPresetValue,
} from "../../shared/reporting/period";
import { addUtcDays, startOfUtcDay, startOfUtcMonth } from "../../shared/date";
import { DEFAULT_USER_LOCALE, type UserLocale } from "../../user-locale";

export type PeriodSpecifier =
  PeriodPresetValue | ExplicitPeriodSelection["granularity"];

type NormalizedPeriodBase = {
  granularity: ExplicitPeriodSelection["granularity"];
  periodSpecifier: PeriodSpecifier;
  year: number;
  month: number | null;
  multiYear?: MultiYearCoverage;
};

export type NormalizedPeriodSelection = NormalizedPeriodBase & {
  periodValue: string;
  from: Date;
  to: Date;
  label: string;
};

function endOfUtcMonth(year: number, month: number): Date {
  return fromUtcPlainDate(
    Temporal.PlainDate.from({ year, month: month + 1, day: 1 })
      .add({ months: 1 })
      .subtract({ days: 1 }),
  );
}

function endOfUtcYear(year: number): Date {
  return fromUtcPlainDate(
    Temporal.PlainDate.from({ year, month: 12, day: 31 }),
  );
}

function addUtcMonths(date: Date, months: number): Date {
  return fromUtcPlainDate(
    toUtcPlainDate(date).with({ day: 1 }).add({ months }),
  );
}

function normalizePeriodBase(args: {
  periodValue: string;
  now: Date;
}): NormalizedPeriodBase {
  const { periodValue, now } = args;
  const currentMonthStart = startOfUtcMonth(now);

  if (periodValue === PERIOD_PRESET_MTD) {
    return {
      granularity: "month",
      periodSpecifier: PERIOD_PRESET_MTD,
      year: toUtcPlainDate(currentMonthStart).year,
      month: toUtcPlainDate(currentMonthStart).month - 1,
    };
  }

  if (periodValue === PERIOD_PRESET_LAST_MONTH) {
    const lastMonthStart = addUtcMonths(currentMonthStart, -1);
    return {
      granularity: "month",
      periodSpecifier: PERIOD_PRESET_LAST_MONTH,
      year: toUtcPlainDate(lastMonthStart).year,
      month: toUtcPlainDate(lastMonthStart).month - 1,
    };
  }

  if (periodValue === PERIOD_PRESET_YTD) {
    return {
      granularity: "year",
      periodSpecifier: PERIOD_PRESET_YTD,
      year: toUtcPlainDate(currentMonthStart).year,
      month: null,
    };
  }

  if (periodValue === PERIOD_PRESET_LAST_YEAR) {
    return {
      granularity: "year",
      periodSpecifier: PERIOD_PRESET_LAST_YEAR,
      year: toUtcPlainDate(currentMonthStart).year - 1,
      month: null,
    };
  }

  const explicitMonth = parseExplicitMonthPeriod(periodValue);
  if (explicitMonth) {
    return {
      granularity: "month",
      periodSpecifier: "month",
      year: explicitMonth.year,
      month: explicitMonth.month,
    };
  }

  const explicitYear = parseExplicitYearPeriod(periodValue);
  if (explicitYear) {
    return {
      granularity: "year",
      periodSpecifier: "year",
      year: explicitYear.year,
      month: null,
    };
  }

  return normalizePeriodBase({ periodValue: DEFAULT_PERIOD_VALUE, now });
}

function clampExplicitSelectionToBounds(args: {
  base: NormalizedPeriodBase;
  now: Date;
  firstBookingDate: Date | null | undefined;
}): NormalizedPeriodBase {
  const { base, now, firstBookingDate } = args;

  if (base.periodSpecifier !== "month" && base.periodSpecifier !== "year") {
    return base;
  }

  const currentYear = toUtcPlainDate(now).year;
  const currentMonth = toUtcPlainDate(now).month - 1;
  const hasNoBookings = firstBookingDate === null;
  const firstBookingDay = firstBookingDate
    ? startOfUtcDay(firstBookingDate)
    : null;

  if (base.granularity === "month") {
    const month = base.month ?? 0;
    const monthIndex = base.year * 12 + month;
    const minMonthIndex = firstBookingDay
      ? toUtcPlainDate(firstBookingDay).year * 12 +
        (toUtcPlainDate(firstBookingDay).month - 1)
      : hasNoBookings
        ? currentYear * 12 + currentMonth
        : monthIndex;
    const maxMonthIndex = currentYear * 12 + currentMonth;

    const clampedMonthIndex = Math.min(
      Math.max(monthIndex, minMonthIndex),
      maxMonthIndex,
    );
    const clampedYear = Math.floor(clampedMonthIndex / 12);
    const clampedMonth = clampedMonthIndex % 12;

    return {
      ...base,
      year: clampedYear,
      month: clampedMonth,
    };
  }

  const minYear = firstBookingDay
    ? toUtcPlainDate(firstBookingDay).year
    : hasNoBookings
      ? currentYear
      : base.year;
  return {
    ...base,
    year: Math.min(Math.max(base.year, minYear), currentYear),
  };
}

export function buildPeriodLabel(
  base: NormalizedPeriodBase & { from: Date; to: Date },
  locale: UserLocale = DEFAULT_USER_LOCALE,
): string {
  if (base.granularity === "month") {
    const month = base.month ?? 0;
    return formatMonthPeriodLabel(base.year, month, locale);
  }

  if (base.granularity === "rolling") {
    return formatRollingPeriodLabel(base.from, base.to, locale);
  }
  if (base.multiYear && "rangeUnit" in base.multiYear)
    return rangeLabel(base.multiYear.rangeUnit, base.from, base.to, locale);
  if (base.multiYear?.lifetime === "all-time")
    return lifetimeLabel(base.from, base.to, locale);
  if (base.multiYear)
    return multiYearLabel(base.year, base.multiYear.yearCount);
  return String(base.year);
}

export function resolvePeriodSelection(args: {
  periodValue: string;
  now?: Date;
  firstBookingDate?: Date | null;
  locale?: UserLocale;
}): NormalizedPeriodSelection {
  const now = startOfUtcDay(args.now ?? new Date());
  const normalizedPeriodValue = normalizePeriodValue(args.periodValue);
  const firstBookingDateForClamping =
    args.firstBookingDate === undefined
      ? undefined
      : args.firstBookingDate
        ? startOfUtcDay(args.firstBookingDate)
        : null;
  const span = parseMultiYearRequest(normalizedPeriodValue);
  if (span && "rangeUnit" in span) {
    const { from, toExclusive, multiYear } = resolveCalendarRange(
      span,
      firstBookingDateForClamping,
      addUtcDays(now, -1),
    );
    const to = addUtcDays(toExclusive, -1);
    return {
      granularity: "multi-year",
      periodSpecifier: "multi-year",
      periodValue: span.value,
      year: toUtcPlainDate(to).year,
      month: null,
      from,
      to,
      multiYear,
      label: rangeLabel(
        span.rangeUnit,
        from,
        to,
        args.locale ?? DEFAULT_USER_LOCALE,
      ),
    };
  }
  if (span && "lifetime" in span) {
    const { year, multiYear, from, toExclusive } = resolveLifetimeRange(
      span,
      now,
      firstBookingDateForClamping,
    );
    const selection = {
      granularity: "multi-year",
      periodSpecifier: span.year === null ? span.lifetime : "multi-year",
      periodValue: span.value,
      year,
      month: null,
      multiYear,
      from,
      to: addUtcDays(toExclusive, -1),
    } as const;
    return { ...selection, label: buildPeriodLabel(selection, args.locale) };
  }
  if (span) {
    const { year, multiYear, from, toExclusive } = resolveMultiYearRange(
      span,
      now,
      firstBookingDateForClamping,
    );
    return {
      granularity: "multi-year",
      periodSpecifier: span.year === null ? span.value : "multi-year",
      periodValue:
        span.year === null
          ? span.value
          : multiYearPeriod(span.requestedYears, year).value,
      year,
      month: null,
      multiYear,
      from,
      to: addUtcDays(toExclusive, -1),
      label: multiYearLabel(year, multiYear.yearCount),
    };
  }
  const requested = parseRollingPeriod(normalizedPeriodValue);
  if (requested) {
    const end = resolveRollingEnd(requested, now, firstBookingDateForClamping);
    const range = getExplicitPeriodDateRange(end, firstBookingDateForClamping);
    const to = addUtcDays(range.toExclusive, -1);
    // Use a period before the book start for the existing empty-data path.
    const from = range.from > to ? startOfUtcMonth(to) : range.from;
    return {
      granularity: "rolling",
      periodSpecifier: "rolling",
      periodValue: end.value,
      year: end.year,
      month: end.month,
      from,
      to,
      label: formatRollingPeriodLabel(from, to, args.locale),
    };
  }
  const base = clampExplicitSelectionToBounds({
    base: normalizePeriodBase({ periodValue: normalizedPeriodValue, now }),
    now,
    firstBookingDate: firstBookingDateForClamping,
  });

  const currentYear = toUtcPlainDate(now).year;
  const currentMonth = toUtcPlainDate(now).month - 1;
  const firstBookingDate = firstBookingDateForClamping ?? null;

  const year = base.year;
  const month = base.month;

  let from: Date;
  let to: Date;

  if (base.granularity === "month") {
    const monthIndex = month ?? 0;
    from = fromUtcPlainDate(
      Temporal.PlainDate.from({ year, month: monthIndex + 1, day: 1 }),
    );
    const isCurrentMonth = year === currentYear && monthIndex === currentMonth;
    to = isCurrentMonth ? addUtcDays(now, -1) : endOfUtcMonth(year, monthIndex);
  } else {
    const startMonth =
      firstBookingDate && year === toUtcPlainDate(firstBookingDate).year
        ? toUtcPlainDate(firstBookingDate).month - 1
        : 0;
    from = fromUtcPlainDate(
      Temporal.PlainDate.from({ year, month: startMonth + 1, day: 1 }),
    );
    const isCurrentYear = year === currentYear;
    to = isCurrentYear ? addUtcDays(now, -1) : endOfUtcYear(year);
  }

  if (to < from) {
    to = from;
  }

  const periodValue =
    base.granularity === "month"
      ? formatMonthPeriodValue(base.year, base.month ?? 0)
      : String(base.year).padStart(4, "0");

  return {
    periodValue:
      base.periodSpecifier === "month" || base.periodSpecifier === "year"
        ? periodValue
        : base.periodSpecifier,
    periodSpecifier: base.periodSpecifier,
    granularity: base.granularity,
    year: base.year,
    month: base.granularity === "month" ? (base.month ?? 0) : null,
    from,
    to,
    label: buildPeriodLabel({ ...base, from, to }, args.locale),
  };
}

export function tracksFlowValuation(
  selection: NormalizedPeriodSelection,
  bookStart: Date,
) {
  return (
    !!selection.multiYear ||
    ((selection.granularity === "year" ||
      selection.granularity === "rolling") &&
      completeReportMonths(selection.from, selection.to, bookStart) >= 2)
  );
}

export function getPeriodEndExclusive(periodEnd: Date): Date {
  return addUtcDays(startOfUtcDay(periodEnd), 1);
}

// Keep the calendar range for labels and navigation. Opening balances are
// booked on the day before the book starts, even within the first month.
export function getEffectivePeriodStart({
  from,
  to,
  minPeriodDate,
}: Pick<NormalizedPeriodSelection, "from" | "to"> & { minPeriodDate: Date }) {
  return minPeriodDate > from && minPeriodDate <= to ? minPeriodDate : from;
}
