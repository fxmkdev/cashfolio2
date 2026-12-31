import { Temporal } from "@/shared/temporal";
import { toUtcPlainDate, fromUtcPlainDate } from "@/shared/temporal-adapters";
import {
  adjacentRange,
  calendarSpan,
  parseCalendarRange,
  rangeLabel,
  rangeValue,
  type RangeUnit,
} from "@/shared/reporting/calendar-range";
import {
  isYearSpan,
  multiYearPeriod,
} from "@/shared/reporting/multi-year-period";
import { rollingPeriod } from "@/shared/reporting/period";
import {
  lifetimePin,
  parseLifetimePeriod,
  type LifetimePreset,
} from "@/shared/reporting/lifetime-period";
import type { ExplicitPeriodSelection } from "./period";
export type PeriodMode = ExplicitPeriodSelection["granularity"];

export type MonthBounds = { minMonth: number; maxMonth: number };

export function getMonthBoundsForYear(args: {
  year: number;
  minBookingDate: Date | null;
  maxDate: Date;
}): MonthBounds {
  const { year, minBookingDate, maxDate } = args;

  let minMonth = 0;
  let maxMonth = 11;

  if (minBookingDate) {
    if (toUtcPlainDate(minBookingDate).year === year) {
      minMonth = toUtcPlainDate(minBookingDate).month - 1;
    }
  } else if (toUtcPlainDate(maxDate).year === year) {
    minMonth = toUtcPlainDate(maxDate).month - 1;
  }

  if (toUtcPlainDate(maxDate).year === year) {
    maxMonth = toUtcPlainDate(maxDate).month - 1;
  }

  return {
    minMonth,
    maxMonth,
  };
}

export function getYearBounds(args: {
  minBookingDate: Date | null;
  maxDate: Date;
}): { minYear: number; maxYear: number } {
  return {
    minYear: args.minBookingDate
      ? toUtcPlainDate(args.minBookingDate).year
      : toUtcPlainDate(args.maxDate).year,
    maxYear: toUtcPlainDate(args.maxDate).year,
  };
}

export function toMonthIndex(year: number, month: number): number {
  return year * 12 + month;
}

export function fromMonthIndex(monthIndex: number): {
  year: number;
  month: number;
} {
  return {
    year: Math.floor(monthIndex / 12),
    month: monthIndex % 12,
  };
}

type Day = Temporal.PlainDate;
export type Selection = { unit: RangeUnit; from: Day; to: Day };
export function selectedUnits(unit: RangeUnit, a: Day, b = a): Selection {
  const reverse = Temporal.PlainDate.compare(a, b) > 0;
  const { start, end } = calendarSpan(unit, reverse ? b : a, reverse ? a : b);
  return { unit, from: start, to: end.subtract({ days: 1 }) };
}
export function selectionLabel(selection: Selection, locale: string) {
  return rangeLabel(
    selection.unit,
    fromUtcPlainDate(selection.from),
    fromUtcPlainDate(selection.to),
    locale,
  );
}

type PickerInput = {
  periodMode: PeriodMode;
  selectedYear: number;
  selectedMonth: number | null;
  requestedYears?: number;
  lifetime?: LifetimePreset;
  range?: string;
  navigationStart?: Date | null;
  minDate: Date | null;
  maxDate: Date;
  today: Date;
  report: boolean;
  hasPeriodFilter: boolean;
};
const before = (a: Day, b: Day) => Temporal.PlainDate.compare(a, b) < 0;
function trailing(unit: RangeUnit, to: Day, n: number): Selection {
  return { unit, from: to.add({ days: 1 }).subtract({ [unit]: n }), to };
}

function calendarBounds(args: PickerInput) {
  const { report } = args;
  const today = toUtcPlainDate(args.today);
  const yesterday = today.subtract({ days: 1 });
  const min = args.minDate ? toUtcPlainDate(args.minDate) : today;
  const max = report ? yesterday : toUtcPlainDate(args.maxDate);
  const navigationStart = args.navigationStart
    ? toUtcPlainDate(args.navigationStart)
    : min;
  const firstYear = min.year + (min.dayOfYear === 1 ? 0 : 1);
  const years = today.year - firstYear;
  const lastMonth = today.with({ day: 1 }).subtract({ days: 1 });
  const lastYear = today.with({ month: 1, day: 1 }).subtract({ days: 1 });
  const clamp = (s: Selection): Selection => ({
    ...s,
    from: before(s.from, min) ? min : s.from,
    to: report && before(max, s.to) ? max : s.to,
  });
  const available = (s: Selection) =>
    !before(max, min) && !before(s.to, min) && !before(max, s.from);

  // An account can start partway through a range. Preserve the whole
  // interval but don't offer periods ending before the first active unit.
  const canApply = (s: Selection) =>
    available(s) && !before(s.to, navigationStart);
  return {
    today,
    report,
    min,
    max,
    navigationStart,
    firstYear,
    years,
    lastMonth,
    lastYear,
    clamp,
    available,
    canApply,
  };
}
type Bounds = ReturnType<typeof calendarBounds>;

function appliedRange(args: PickerInput, bounds: Bounds): Selection {
  const { periodMode, selectedYear, selectedMonth, lifetime, requestedYears } =
    args;
  const { min, max, firstYear, lastYear, years } = bounds;
  const date = Temporal.PlainDate.from({
    year: selectedYear,
    month: (selectedMonth ?? 0) + 1,
    day: 1,
  });
  const custom = args.range ? parseCalendarRange(args.range) : null;
  const pinned = args.range ? parseLifetimePeriod(args.range) : null;

  if (custom)
    return { unit: custom.rangeUnit, from: custom.from, to: custom.to };
  if (pinned)
    return {
      unit: pinned.lifetime === "all-time" ? "months" : "years",
      from: Temporal.PlainDate.from(pinned.from),
      to: Temporal.PlainDate.from(pinned.to),
    };
  if (lifetime === "all-time") return { unit: "months", from: min, to: max };
  if (lifetime) return trailing("years", lastYear, years);
  if (periodMode === "rolling")
    return trailing("months", date.with({ day: date.daysInMonth }), 12);
  if (requestedYears) {
    const actual = Math.max(
      0,
      Math.min(requestedYears, date.year - firstYear + 1),
    );
    return trailing("years", date.with({ month: 12, day: 31 }), actual);
  }
  return selectedUnits(periodMode === "year" ? "years" : "months", date);
}

function selectionValue(
  s: Selection,
  { lastMonth, firstYear, today, report, min }: Bounds,
) {
  const { unit, from, to } = s;
  const { count } = calendarSpan(unit, from, to);
  if (!report && before(from, min)) return rangeValue(unit, min, to);
  if (count === 1)
    return unit === "years"
      ? String(to.year)
      : to.toPlainYearMonth().toString();
  if (unit === "months" && count === 12 && !before(lastMonth, to))
    return rollingPeriod(to.year, to.month - 1).value;
  if (
    unit === "years" &&
    isYearSpan(count) &&
    from.year >= firstYear &&
    to.year < today.year
  )
    return multiYearPeriod(count, to.year).value;
  return rangeValue(unit, from, to);
}

function adjacentChoice(
  args: PickerInput,
  bounds: Bounds,
  applied: Selection,
  dir: 1 | -1,
) {
  const { max, min, navigationStart, lastMonth, lastYear, available, clamp } =
    bounds;
  const { periodMode, requestedYears } = args;
  const custom = periodMode === "multi-year" && !requestedYears;
  const { unit, from, to } = applied;
  const { count } = calendarSpan(unit, from, to);
  let target = { unit, ...adjacentRange(unit, from, to, dir) };
  if (before(target.to, navigationStart)) {
    if (dir < 0 || count > 1) return null;
    target = selectedUnits(unit, navigationStart);
  }
  if (!available(target)) return null;
  if (count > 1 || requestedYears) {
    if (before(target.from, min)) return null;
    if (!custom && before(unit === "months" ? lastMonth : lastYear, target.to))
      return null;
    if (
      before(max, target.to) &&
      !selectedUnits(unit, max).to.equals(target.to)
    )
      return null;
  }
  return {
    value: custom
      ? rangeValue(unit, clamp(target).from, target.to)
      : selectionValue(target, bounds),
    selection: clamp(target),
  };
}

type Choice = { value: string; selection: Selection; selected: boolean };

// Keep the active shortcut, then prefer the first familiar calendar label.
function distinctChoices<K extends string>(picks: Record<K, Choice | null>) {
  const byRange = new Map<string, Choice>();
  for (const name in picks) {
    const choice = picks[name];
    if (!choice) continue;
    const { from, to } = choice.selection;
    const key = from.toString() + "/" + to.toString();
    if (choice.selected || !byRange.has(key)) byRange.set(key, choice);
  }
  const visible = new Set(byRange.values());
  for (const key in picks) {
    const choice = picks[key];
    if (choice && !visible.has(choice)) picks[key] = null;
  }
  return picks;
}

function quickPicks(
  { report }: PickerInput,
  bounds: Bounds,
  active: Selection | null,
  fullHistory?: LifetimePreset,
) {
  const { today, min, max, lastMonth, lastYear, years, clamp, canApply } =
    bounds;
  function shortcut(s: Selection, preset?: string) {
    if (!canApply(s)) return null;
    const selection = clamp(s);
    const key = report && preset ? preset : selectionValue(s, bounds);
    return {
      value: key,
      selection,
      selected:
        !fullHistory &&
        active?.unit === s.unit &&
        active.from.equals(selection.from) &&
        active.to.equals(selection.to),
    };
  }
  function lifetimeChoice(kind: LifetimePreset) {
    const all = kind === "all-time";
    if (!all && years < 1) return null;
    const selection: Selection = all
      ? {
          unit: "months",
          from: min,
          to: report ? max : max.with({ day: max.daysInMonth }),
        }
      : trailing("years", lastYear, years);
    if (!canApply(selection)) return null;
    const from = selection.from.toString(),
      to = selection.to.toString();
    return {
      selection,
      selected: fullHistory === kind,
      value: report
        ? kind
        : all
          ? rangeValue(selection.unit, selection.from, selection.to)
          : lifetimePin(kind, from, to),
    };
  }
  const twelve = trailing("months", lastMonth, 12);
  return {
    noClosedMonths: !canApply(selectedUnits("months", lastMonth)),
    ...distinctChoices({
      currentMonth: shortcut(selectedUnits("months", today)),
      lastMonth: shortcut(selectedUnits("months", lastMonth), "last-month"),
      currentYear: shortcut(selectedUnits("years", today)),
      lastYear: shortcut(selectedUnits("years", lastYear), "last-year"),
      lastTwelve: before(twelve.from, min) ? null : shortcut(twelve),
      complete: lifetimeChoice("all-complete-years"),
      all: lifetimeChoice("all-time"),
    }),
    spans: ([3, 5, 10] as const).map((n) => ({
      n,
      choice:
        years > n
          ? shortcut(trailing("years", lastYear, n), "last-" + n + "-years")
          : null,
    })),
  };
}

export function calendarSelection(args: PickerInput) {
  const bounds = calendarBounds(args);
  const { min, max, available, clamp, canApply } = bounds;
  const applied = appliedRange(args, bounds);
  const active =
    args.hasPeriodFilter &&
    available(applied) &&
    !before(applied.to, applied.from)
      ? clamp(applied)
      : null;
  const bookingLifetime =
    !args.report &&
    args.periodMode === "multi-year" &&
    !args.lifetime &&
    applied.unit === "months" &&
    applied.from.equals(min) &&
    applied.to.equals(max.with({ day: max.daysInMonth }));
  const lifetime = bookingLifetime ? "all-time" : args.lifetime;
  // Linked single calendar periods before the ledger minimum can still step forward.
  const canStep =
    args.hasPeriodFilter &&
    !lifetime &&
    (active || args.periodMode === "year" || args.periodMode === "month");
  return {
    min,
    max,
    firstBooking: bounds.navigationStart,
    empty: before(max, min),
    active,
    lifetime,
    canApply,
    clamp,
    picks: quickPicks(args, bounds, active, lifetime),
    value: (s: Selection) => selectionValue(s, bounds),
    previous: canStep ? adjacentChoice(args, bounds, applied, -1) : null,
    next: canStep ? adjacentChoice(args, bounds, applied, 1) : null,
  };
}
export type CalendarSelection = ReturnType<typeof calendarSelection>;
