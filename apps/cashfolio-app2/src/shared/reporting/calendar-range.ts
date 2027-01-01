import { Temporal } from "../temporal";
import { fromUtcPlainDate, toUtcPlainDate } from "../temporal-adapters";

export type RangeUnit = "months" | "years";
type Day = Temporal.PlainDate;

export function rangeValue(unit: RangeUnit, from: Day, to: Day) {
  return [unit, from.toString(), to.toString()].join("_");
}

export function parseCalendarRange(value: string) {
  const match = /^(months|years)_(\d{4}-\d\d-\d\d)_(\d{4}-\d\d-\d\d)$/.exec(
    value,
  );
  if (!match || match[2] < "1000-01-01" || match[2] > match[3]) return null;
  try {
    const from = Temporal.PlainDate.from(match[2]);
    const to = Temporal.PlainDate.from(match[3]);
    const rangeUnit: RangeUnit = match[1] === "months" ? "months" : "years";
    return {
      granularity: "multi-year" as const,
      rangeUnit,
      from,
      to,
      year: to.year,
      month: null,
      value: rangeValue(rangeUnit, from, to),
    };
  } catch {
    return null;
  }
}
export type CalendarRange = NonNullable<ReturnType<typeof parseCalendarRange>>;

export function startOfUnit(date: Day, unit: RangeUnit) {
  return date.with({ day: 1, month: unit === "months" ? date.month : 1 });
}

export function calendarSpan(unit: RangeUnit, from: Day, to: Day) {
  const start = startOfUnit(from, unit);
  const end = startOfUnit(to, unit).add({ [unit]: 1 });
  const count = start.until(end, { largestUnit: unit })[unit];
  return { start, end, count };
}

export function adjacentRange(
  unit: RangeUnit,
  from: Day,
  to: Day,
  step: 1 | -1,
) {
  const { start, end, count } = calendarSpan(unit, from, to);
  const shift = { [unit]: step * count };
  return { from: start.add(shift), to: end.add(shift).subtract({ days: 1 }) };
}

// Booking searches may extend into scheduled dates. Only report reads pass
// a cutoff. A report detail link already contains the exact last included day.
export function resolveCalendarRange(
  range: Pick<CalendarRange, "from" | "to" | "rangeUnit">,
  bookStart?: Date | null,
  cutoff?: Date,
) {
  const opening = bookStart && toUtcPlainDate(bookStart);
  const limit = cutoff && toUtcPlainDate(cutoff);
  const from =
    opening && Temporal.PlainDate.compare(opening, range.from) > 0
      ? opening
      : range.from;
  const to =
    limit && Temporal.PlainDate.compare(limit, range.to) < 0 ? limit : range.to;
  if (Temporal.PlainDate.compare(from, to) > 0)
    throw new Error("Period outside book bounds.");
  const end = to.add({ days: 1 });
  const partialYears = from.dayOfYear !== 1 || end.dayOfYear !== 1;
  return {
    from: fromUtcPlainDate(from),
    toExclusive: fromUtcPlainDate(end),
    multiYear: {
      rangeUnit: range.rangeUnit,
      pin: rangeValue(range.rangeUnit, from, to),
      partialYears,
      yearCount: to.year - from.year + 1,
      monthCount:
        from.day === 1 && end.day === 1
          ? from.until(end, { largestUnit: "months" }).months
          : 0,
    },
  };
}
export type RangeCoverage = ReturnType<
  typeof resolveCalendarRange
>["multiYear"] & { lifetime?: never; requestedYears?: never };

export function rangeLabel(
  unit: RangeUnit,
  from: Date,
  to: Date,
  locale: string,
) {
  const first = toUtcPlainDate(from),
    last = toUtcPlainDate(to);
  const { start, end } = calendarSpan(unit, first, last);
  if (!start.equals(first) || !end.equals(last.add({ days: 1 })))
    return new Intl.DateTimeFormat(locale, {
      timeZone: "UTC",
      dateStyle: "medium",
    }).formatRange(from, to);
  const format = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    year: "numeric",
    month: unit === "months" ? "short" : undefined,
  });
  return format.format(from) === format.format(to)
    ? format.format(from)
    : [format.format(from), format.format(to)].join(
        unit === "years" ? "–" : " – ",
      );
}
