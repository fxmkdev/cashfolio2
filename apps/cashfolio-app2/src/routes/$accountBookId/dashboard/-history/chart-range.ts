import type { TFunction } from "i18next";
import { Temporal } from "@/shared/temporal";
import {
  calendarSpan,
  startOfUnit,
  type RangeUnit,
} from "@/shared/reporting/calendar-range";
import type { ContextSource } from "./context-page";

export type Lookback = "Report" | "6M" | "1Y" | "3Y" | "5Y" | "10Y" | "All";
export type Dates = { from: string; to: string };
export type Viewport = Dates & { preset?: Lookback };
export type Calendar = ReturnType<typeof historyCalendar>;

export function historyCalendar(
  { overview, base }: Pick<ContextSource, "overview" | "base">,
  yearly: boolean,
) {
  const unit: RangeUnit = yearly ? "years" : "months";
  const opening = overview.minBookingDate.slice(0, 10);
  const start = overview.periodDateRange.from.slice(0, 10);
  const report = {
    from: opening > start ? opening : start,
    to: overview.periodDateRange.to.slice(0, 10),
  };
  // Use the same UTC day as the server snapshot, including on the first day of a month.
  const last = Temporal.PlainDate.from(
    base.freshness?.utcDay ?? overview.maxDate.slice(0, 10),
  )
    .subtract({ days: 1 })
    .toString();
  const domain = { from: opening, to: last };
  const {
    start: first,
    end,
    count,
  } = calendarSpan(
    unit,
    Temporal.PlainDate.from(opening),
    Temporal.PlainDate.from(last),
  );
  const at = (index: number) => first.add({ [unit]: index });
  const index = (date: string) =>
    first.until(startOfUnit(Temporal.PlainDate.from(date), unit), {
      largestUnit: unit,
    })[unit];
  const key = (i: number) =>
    at(i)
      .toString()
      .slice(0, yearly ? 4 : 7);
  const span = (left: number, right: number): Dates => ({
    from: left <= 0 ? opening : at(left).toString(),
    to:
      right >= count - 1
        ? last
        : at(right + 1)
            .subtract({ days: 1 })
            .toString(),
  });
  const snap = ({ from, to }: Dates) =>
    span(
      Math.max(0, Math.min(count - 1, index(from))),
      Math.max(0, Math.min(count - 1, index(to))),
    );
  return {
    unit,
    domain,
    report,
    first,
    end,
    count,
    at,
    index,
    key,
    span,
    snap,
  };
}

export function sameDates(a: Dates, b: Dates) {
  return a.from === b.from && a.to === b.to;
}

export function rangePresets(calendar: Calendar, t: TFunction) {
  const { unit, report, domain, index, span, snap } = calendar;
  const choices: { value: Lookback; label: string; dates: Dates }[] = [];
  const covered = snap(report);
  const last = index(covered.to);
  const single = index(covered.from) === last;
  if (!single)
    choices.push({
      value: "Report",
      label: t("reports:historyReport"),
      dates: covered,
    });
  const durations: [Lookback, number, string][] =
    unit === "months"
      ? [
          ["6M", 6, t("chart:sixMonths")],
          ["1Y", 12, t("chart:oneYear")],
          ["3Y", 36, t("chart:threeYears")],
          ["5Y", 60, t("chart:fiveYears")],
        ]
      : [
          ["3Y", 3, t("chart:threeYears")],
          ["5Y", 5, t("chart:fiveYears")],
          ["10Y", 10, t("chart:tenYears")],
        ];
  for (const [i, [value, size, label]] of durations.entries()) {
    // Only the default duration can fill forward from the book opening.
    if (size > last + 1 && !(single && i === 0)) continue;
    const start = Math.max(0, last + 1 - size);
    const dates = span(start, start + size - 1);
    if (!sameDates(dates, covered) && !sameDates(dates, domain))
      choices.push({ value, label, dates });
  }
  if (single || !sameDates(covered, domain))
    choices.push({ value: "All", label: t("chart:all"), dates: domain });
  return choices;
}

// Keep a single UTC time domain so a report boundary can fall inside a bar.
export function zoomRatio({ first, end, index, at }: Calendar, dates: Dates) {
  const days = first.until(end).days;
  return {
    start: first.until(at(index(dates.from))).days / days,
    end: first.until(at(index(dates.to) + 1)).days / days,
  };
}

export function navigatorDates(
  { first, end: last, span, index }: Calendar,
  start: number,
  end: number,
) {
  const size = first.until(last).days;
  const unit = (offset: number) =>
    index(first.add({ days: offset }).toString());
  // Ignore tiny rounding errors when a handle is on an exact day boundary.
  const left = Math.max(0, Math.min(size - 1, Math.floor(start * size + 1e-6)));
  const right = Math.min(
    size - 1,
    Math.max(left, Math.ceil(end * size - 1e-6) - 1),
  );
  return span(unit(left), unit(right));
}
