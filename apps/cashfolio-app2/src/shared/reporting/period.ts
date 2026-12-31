import {
  parseCalendarRange,
  rangeLabel,
  resolveCalendarRange,
  type CalendarRange,
} from "./calendar-range";
import {
  LIFETIME_PRESETS,
  parseLifetimePeriod,
  resolveLifetimeRange,
  lifetimeLabel,
} from "./lifetime-period";
import {
  MULTI_YEAR_PRESETS,
  multiYearPeriod,
  multiYearLabel,
  parseMultiYearPeriod,
  resolveMultiYearRange,
  type MultiYearPeriod,
  type MultiYearCoverage,
} from "./multi-year-period";
import { addUtcDays } from "../date";
import { Temporal } from "../temporal";
import { fromUtcPlainDate, toUtcPlainDate } from "../temporal-adapters";
import { DEFAULT_USER_LOCALE } from "@/user-locale";

const PERIOD_MONTH_REGEX = /^(\d{4})-(\d{2})$/;
const PERIOD_YEAR_REGEX = /^(\d{4})$/;
export const PERIOD_MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const PERIOD_PRESET_MTD = "mtd";
export const PERIOD_PRESET_YTD = "ytd";
export const PERIOD_PRESET_LAST_MONTH = "last-month";
export const PERIOD_PRESET_LAST_YEAR = "last-year";

export const PERIOD_PRESET_VALUES = [
  PERIOD_PRESET_MTD,
  PERIOD_PRESET_YTD,
  PERIOD_PRESET_LAST_MONTH,
  PERIOD_PRESET_LAST_YEAR,
  ...MULTI_YEAR_PRESETS,
  ...LIFETIME_PRESETS,
] as const;

export type PeriodPresetValue = (typeof PERIOD_PRESET_VALUES)[number];

export const DEFAULT_PERIOD_VALUE: PeriodPresetValue = PERIOD_PRESET_LAST_MONTH;

export type ExplicitMonthPeriod = {
  year: number;
  month: number; // 0-based
  value: string;
};

export type ExplicitYearPeriod = {
  year: number;
  value: string;
};

export type RollingPeriod = ExplicitMonthPeriod & { granularity: "rolling" };

export type ExplicitPeriodSelection =
  | CalendarRange
  | NonNullable<ReturnType<typeof parseLifetimePeriod>>
  | MultiYearPeriod
  | RollingPeriod
  | {
      granularity: "month";
      year: number;
      month: number;
      value: string;
    }
  | {
      granularity: "year";
      year: number;
      month: null;
      value: string;
    };

export function formatMonthPeriodValue(year: number, month: number): string {
  return `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}`;
}

export function formatMonthPeriodLabel(
  year: number,
  month: number,
  locale = DEFAULT_USER_LOCALE,
): string {
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(
    fromUtcPlainDate(
      Temporal.PlainDate.from({ year, month: month + 1, day: 1 }),
    ),
  );
}

export function parseExplicitMonthPeriod(
  value: string,
): ExplicitMonthPeriod | null {
  const match = PERIOD_MONTH_REGEX.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  if (year < 1000) return null;
  const monthOneBased = Number(match[2]);
  if (monthOneBased < 1 || monthOneBased > 12) {
    return null;
  }

  const month = monthOneBased - 1;
  return {
    year,
    month,
    value: formatMonthPeriodValue(year, month),
  };
}

export function parseExplicitYearPeriod(
  value: string,
): ExplicitYearPeriod | null {
  const match = PERIOD_YEAR_REGEX.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  if (year < 1000) return null;
  return {
    year,
    value: String(year).padStart(4, "0"),
  };
}

export function rollingPeriod(year: number, month: number): RollingPeriod {
  return {
    granularity: "rolling",
    year,
    month,
    value: `12m-${formatMonthPeriodValue(year, month)}`,
  };
}

export function parseRollingPeriod(value: string): RollingPeriod | null {
  if (!value.startsWith("12m-")) return null;
  const end = parseExplicitMonthPeriod(value.slice(4));
  return end && rollingPeriod(end.year, end.month);
}

// The end month is inclusive. Even a book with no closed month yet must
// never move the upper bound into the current month.
export function resolveRollingEnd(
  requested: RollingPeriod | null,
  today: Date,
  bookStart?: Date | null,
): RollingPeriod {
  const latest = toUtcPlainDate(today)
    .toPlainYearMonth()
    .subtract({ months: 1 });
  let end = requested
    ? Temporal.PlainYearMonth.from({
        year: requested.year,
        month: requested.month + 1,
      })
    : latest;
  if (bookStart) {
    const first = toUtcPlainDate(bookStart).toPlainYearMonth();
    if (Temporal.PlainYearMonth.compare(end, first) < 0) end = first;
  }
  if (Temporal.PlainYearMonth.compare(end, latest) > 0) end = latest;
  return rollingPeriod(end.year, end.month - 1);
}

export function formatRollingPeriodLabel(
  from: Date,
  to: Date,
  locale = DEFAULT_USER_LOCALE,
): string {
  if (from > to) return "12 Months";
  if (toUtcPlainDate(from).day !== 1) {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeZone: "UTC",
    }).formatRange(from, to);
  }
  const formatter = new Intl.DateTimeFormat(locale, {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const start = formatter.format(from);
  const end = formatter.format(to);
  return start === end ? start : `${start} – ${end}`;
}

export function getSelectedExplicitPeriodValue(args: {
  selectedGranularity: ExplicitPeriodSelection["granularity"];
  selectedYear: number;
  selectedMonth: number | null;
  multiYear?: MultiYearCoverage;
}): string {
  const { selectedYear: year, selectedMonth: month } = args;
  if (args.selectedGranularity === "multi-year") {
    if (!args.multiYear) throw new Error("Missing multi-year coverage.");
    if ("pin" in args.multiYear) return args.multiYear.pin;
    return multiYearPeriod(args.multiYear.requestedYears, year).value;
  }
  if (args.selectedGranularity === "year" || month == null)
    return String(year).padStart(4, "0");
  return args.selectedGranularity === "rolling"
    ? rollingPeriod(year, month).value
    : formatMonthPeriodValue(year, month);
}

export function parseExplicitPeriodSelection(
  value: string,
): ExplicitPeriodSelection | null {
  const explicitMonth = parseExplicitMonthPeriod(value);
  if (explicitMonth) {
    return {
      granularity: "month",
      year: explicitMonth.year,
      month: explicitMonth.month,
      value: explicitMonth.value,
    };
  }

  const explicitYear = parseExplicitYearPeriod(value);
  if (explicitYear) {
    return {
      granularity: "year",
      year: explicitYear.year,
      month: null,
      value: explicitYear.value,
    };
  }

  return (
    parseRollingPeriod(value) ??
    parseMultiYearPeriod(value) ??
    parseLifetimePeriod(value) ??
    parseCalendarRange(value)
  );
}

export function normalizeExplicitPeriodValue(
  value: unknown,
): string | undefined {
  return parseExplicitPeriodSelectionFromUnknown(value)?.value;
}

export function parseExplicitPeriodSelectionFromUnknown(
  value: unknown,
): ExplicitPeriodSelection | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const normalized = value.trim().toLowerCase();
  return parseExplicitPeriodSelection(normalized) ?? undefined;
}

export function formatExplicitPeriodSelectionLabel(
  selection: ExplicitPeriodSelection,
  locale = DEFAULT_USER_LOCALE,
  bookStart?: Date | null,
  today = new Date(),
): string {
  if (selection.granularity === "month") {
    return formatMonthPeriodLabel(selection.year, selection.month, locale);
  }

  if (selection.granularity === "rolling") {
    const { from, toExclusive } = getExplicitPeriodDateRange(
      selection,
      bookStart,
    );
    return formatRollingPeriodLabel(from, addUtcDays(toExclusive, -1), locale);
  }
  if (selection.granularity === "multi-year") {
    if ("rangeUnit" in selection) {
      const { from, toExclusive } = resolveCalendarRange(selection, bookStart);
      return rangeLabel(
        selection.rangeUnit,
        from,
        addUtcDays(toExclusive, -1),
        locale,
      );
    }
    if ("lifetime" in selection) {
      const { from, toExclusive } = resolveLifetimeRange(
        selection,
        today,
        bookStart,
      );
      return lifetimeLabel(from, addUtcDays(toExclusive, -1), locale);
    }
    const range = resolveMultiYearRange(selection, today, bookStart);
    return multiYearLabel(range.year, range.multiYear.yearCount);
  }
  return selection.value;
}

export function getExplicitPeriodDateRange(
  selection: ExplicitPeriodSelection,
  bookStart?: Date | null,
  today = new Date(),
): {
  from: Date;
  toExclusive: Date;
} {
  if (selection.granularity === "multi-year") {
    if ("rangeUnit" in selection) {
      const { from, toExclusive } = resolveCalendarRange(selection, bookStart);
      return { from, toExclusive };
    }
    if ("lifetime" in selection) {
      const { from, toExclusive } = resolveLifetimeRange(
        selection,
        today,
        bookStart,
      );
      return { from, toExclusive };
    }
    const { from, toExclusive } = resolveMultiYearRange(
      selection,
      today,
      bookStart,
    );
    return { from, toExclusive };
  }
  if (selection.granularity === "rolling") {
    const end = Temporal.PlainDate.from({
      year: selection.year,
      month: selection.month + 1,
      day: 1,
    }).add({ months: 1 });
    const from = fromUtcPlainDate(end.subtract({ months: 12 }));
    const toExclusive = fromUtcPlainDate(end);
    return {
      from: bookStart && bookStart > from ? bookStart : from,
      toExclusive,
    };
  }
  const from = Temporal.PlainDate.from({
    year: selection.year,
    month: selection.granularity === "month" ? selection.month + 1 : 1,
    day: 1,
  });
  return {
    from: fromUtcPlainDate(from),
    toExclusive: fromUtcPlainDate(
      from.add(
        selection.granularity === "month" ? { months: 1 } : { years: 1 },
      ),
    ),
  };
}

export function isSupportedPeriodValue(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const normalized = value.trim().toLowerCase();

  if ((PERIOD_PRESET_VALUES as readonly string[]).includes(normalized)) {
    return true;
  }

  return parseExplicitPeriodSelection(normalized) != null;
}

export function normalizePeriodValue(value: unknown): string {
  if (typeof value !== "string") {
    return DEFAULT_PERIOD_VALUE;
  }

  const normalized = value.trim().toLowerCase();

  if ((PERIOD_PRESET_VALUES as readonly string[]).includes(normalized)) {
    return normalized;
  }

  return (
    parseExplicitPeriodSelection(normalized)?.value ?? DEFAULT_PERIOD_VALUE
  );
}
