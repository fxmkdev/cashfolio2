import { parseCalendarRange, type RangeCoverage } from "./calendar-range";
import { parseLifetimeRequest, type LifetimeCoverage } from "./lifetime-period";
import { Temporal } from "../temporal";
import { fromUtcPlainDate, toUtcPlainDate } from "../temporal-adapters";

export const YEAR_SPANS = [3, 5, 10] as const;
export type YearSpan = (typeof YEAR_SPANS)[number];
export const MULTI_YEAR_PRESETS = YEAR_SPANS.map(
  (years) => `last-${years}-years` as const,
);
export type MultiYearCoverage =
  | LifetimeCoverage
  | RangeCoverage
  | {
      lifetime?: never;
      requestedYears: YearSpan;
      yearCount: number;
      monthCount: number;
    };

export function isYearSpan(value: unknown): value is YearSpan {
  return YEAR_SPANS.some((years) => years === value);
}

export function multiYearPeriod(requestedYears: YearSpan, year: number) {
  return {
    granularity: "multi-year" as const,
    year,
    month: null,
    requestedYears,
    value: `${requestedYears}y-${year}`,
  };
}

export type MultiYearPeriod = ReturnType<typeof multiYearPeriod>;

export function parseMultiYearPeriod(value: string) {
  const match = /^([1-9]\d?)y-([1-9]\d{3})$/.exec(value);
  const years = Number(match?.[1]);
  return match && isYearSpan(years)
    ? multiYearPeriod(years, Number(match[2]))
    : null;
}

export function parseMultiYearRequest(value: string) {
  const lifetime = parseLifetimeRequest(value) ?? parseCalendarRange(value);
  if (lifetime) return lifetime;
  const requestedYears = YEAR_SPANS.find(
    (years) => value === `last-${years}-years`,
  );
  return requestedYears
    ? {
        requestedYears,
        year: null,
        value: `last-${requestedYears}-years` as const,
      }
    : parseMultiYearPeriod(value);
}

export function completeYearBounds(today: Date, bookStart?: Date | null) {
  const first = bookStart && toUtcPlainDate(bookStart);
  const maxYear = toUtcPlainDate(today).year - 1;
  const minYear = first ? first.year + (first.dayOfYear === 1 ? 0 : 1) : 1000;
  return { minYear, maxYear };
}

// A pinned year is inclusive. Clamp like 12 Months, never into an open year.
// With no complete years the half-open interval is empty at January 1.
export function resolveMultiYearRange(
  request: Pick<MultiYearPeriod, "requestedYears"> & { year: number | null },
  today: Date,
  bookStart?: Date | null,
) {
  const { minYear, maxYear } = completeYearBounds(today, bookStart);
  const { requestedYears } = request;
  const year = Math.min(maxYear, Math.max(minYear, request.year ?? maxYear));
  const yearCount = Math.max(0, Math.min(requestedYears, year - minYear + 1));
  const end = Temporal.PlainDate.from({ year: year + 1, month: 1, day: 1 });
  return {
    year,
    multiYear: { requestedYears, yearCount, monthCount: yearCount * 12 },
    from: fromUtcPlainDate(end.subtract({ years: yearCount })),
    toExclusive: fromUtcPlainDate(end),
  };
}

export function multiYearLabel(year: number, count: number) {
  if (count === 0) return "";
  return count === 1 ? String(year) : `${year - count + 1}–${year}`;
}
