import {
  completeYearBounds,
  multiYearPeriod,
  type YearSpan,
} from "./multi-year-period";
import { Temporal } from "../temporal";
import { fromLocalPlainDate } from "../temporal-adapters";
import { toUtcPlainDate } from "../temporal-adapters";
import {
  formatMonthPeriodValue,
  PERIOD_PRESET_LAST_12_MONTHS,
  rollingPeriod,
  type ExplicitPeriodSelection,
} from "@/shared/reporting/period";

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

function toPickerMonthDate(year: number, month: number): Date {
  return fromLocalPlainDate(
    Temporal.PlainDate.from({ year, month: month + 1, day: 1 }),
    12,
  );
}

function toPickerYearDate(year: number): Date {
  return fromLocalPlainDate(
    Temporal.PlainDate.from({ year, month: 1, day: 1 }),
    12,
  );
}

export type PeriodSelectorModel = {
  periodMode: PeriodMode;
  selectedMonth: number;
  selectedMonthIndex: number;
  minMonthIndex: number;
  maxMonthIndex: number;
  minYear: number;
  maxYear: number;
  selectedYearMonthBounds: MonthBounds;
  canGoToPreviousPeriod: boolean;
  canGoToNextPeriod: boolean;
  bookStart: Date | null;
  minMonthPickerDate: Date;
  maxMonthPickerDate: Date;
  minYearPickerDate: Date;
  maxYearPickerDate: Date;
};

export function buildPeriodSelectorModel(args: {
  selectedGranularity: PeriodMode;
  selectedYear: number;
  selectedMonth: number | null;
  minBookingDate: Date | null;
  maxDate: Date;
}): PeriodSelectorModel {
  const periodMode: PeriodMode = args.selectedGranularity;
  const today = toUtcPlainDate(args.maxDate);
  const latest =
    periodMode === "rolling" ? today.subtract({ months: 1 }) : today;
  const currentYear = latest.year;
  const currentMonth = latest.month - 1;
  const minMonthYear = args.minBookingDate
    ? toUtcPlainDate(args.minBookingDate).year
    : currentYear;
  const minMonthValue = args.minBookingDate
    ? toUtcPlainDate(args.minBookingDate).month - 1
    : currentMonth;
  const minMonthIndex = toMonthIndex(minMonthYear, minMonthValue);
  const maxMonthIndex = toMonthIndex(currentYear, currentMonth);
  const annual = periodMode === "year" || periodMode === "multi-year";
  const { minYear, maxYear } =
    periodMode === "multi-year"
      ? completeYearBounds(args.maxDate, args.minBookingDate)
      : getYearBounds({
          minBookingDate: args.minBookingDate,
          maxDate: args.maxDate,
        });
  const selectedYearMonthBounds = getMonthBoundsForYear({
    year: args.selectedYear,
    minBookingDate: args.minBookingDate,
    maxDate: args.maxDate,
  });
  const selectedMonth =
    !annual && args.selectedMonth != null
      ? args.selectedMonth
      : selectedYearMonthBounds.maxMonth;
  const selectedMonthIndex = toMonthIndex(args.selectedYear, selectedMonth);

  return {
    periodMode,
    selectedMonth,
    selectedMonthIndex,
    minMonthIndex,
    maxMonthIndex,
    minYear,
    maxYear,
    selectedYearMonthBounds,
    canGoToPreviousPeriod: !annual
      ? selectedMonthIndex > minMonthIndex
      : minYear <= maxYear && args.selectedYear > minYear,
    canGoToNextPeriod: !annual
      ? selectedMonthIndex < maxMonthIndex
      : minYear <= maxYear && args.selectedYear < maxYear,
    bookStart: args.minBookingDate,
    minMonthPickerDate: toPickerMonthDate(minMonthYear, minMonthValue),
    maxMonthPickerDate: toPickerMonthDate(currentYear, currentMonth),
    minYearPickerDate: toPickerYearDate(minYear),
    maxYearPickerDate: toPickerYearDate(maxYear),
  };
}

export function getPeriodModeChangeValue(args: {
  nextMode: string;
  periodMode: PeriodMode;
  selectedYear: number;
  selectedYearMaxMonth: number;
}): string | null {
  if (args.nextMode === "rolling" && args.periodMode !== "rolling")
    return PERIOD_PRESET_LAST_12_MONTHS;
  if (args.nextMode !== "month" && args.nextMode !== "year") {
    return null;
  }

  if (args.nextMode === args.periodMode) {
    return null;
  }

  if (args.nextMode === "year") {
    return String(args.selectedYear);
  }

  return formatMonthPeriodValue(args.selectedYear, args.selectedYearMaxMonth);
}

export function getPeriodStepValue(args: {
  periodMode: PeriodMode;
  step: -1 | 1;
  requestedYears?: YearSpan;
  selectedMonthIndex: number;
  minMonthIndex: number;
  maxMonthIndex: number;
  selectedYear: number;
  minYear: number;
  maxYear: number;
}): string | null {
  if (args.periodMode !== "year" && args.periodMode !== "multi-year") {
    const nextMonthIndex = Math.min(
      Math.max(args.selectedMonthIndex + args.step, args.minMonthIndex),
      args.maxMonthIndex,
    );

    if (nextMonthIndex === args.selectedMonthIndex) {
      return null;
    }

    const { year, month } = fromMonthIndex(nextMonthIndex);
    return args.periodMode === "rolling"
      ? rollingPeriod(year, month).value
      : formatMonthPeriodValue(year, month);
  }

  if (args.minYear > args.maxYear) return null;
  const nextYear = Math.min(
    Math.max(args.selectedYear + args.step, args.minYear),
    args.maxYear,
  );
  if (nextYear === args.selectedYear) {
    return null;
  }
  if (args.periodMode === "multi-year")
    return args.requestedYears
      ? multiYearPeriod(args.requestedYears, nextYear).value
      : null;
  return String(nextYear);
}

export function getMonthPickerValue(
  nextValue: string | null,
  mode: PeriodMode = "month",
): string | null {
  if (!nextValue) {
    return null;
  }
  const [yearText, monthText] = nextValue.split("-");
  const year = Number(yearText);
  const monthOneBased = Number(monthText);
  if (!Number.isFinite(year) || !Number.isFinite(monthOneBased)) {
    return null;
  }
  if (monthOneBased < 1 || monthOneBased > 12) {
    return null;
  }
  return mode === "rolling"
    ? rollingPeriod(year, monthOneBased - 1).value
    : formatMonthPeriodValue(year, monthOneBased - 1);
}

export function getYearPickerValue(
  nextValue: string | null,
  requestedYears?: YearSpan,
): string | null {
  if (!nextValue) {
    return null;
  }
  const [yearText] = nextValue.split("-");
  const year = Number(yearText);
  if (!Number.isInteger(year) || year < 1000 || year > 9999) {
    return null;
  }
  return requestedYears
    ? multiYearPeriod(requestedYears, year).value
    : String(year);
}
