import type { LifetimePreset } from "@/shared/reporting/lifetime-period";
import type { YearSpan } from "@/shared/reporting/multi-year-period";
import { formatMonthPeriodValue } from "@/shared/reporting/period";
import {
  buildPeriodSelectorModel,
  fromMonthIndex,
  getMonthPickerValue,
  getPeriodStepValue,
  getYearPickerValue,
  type PeriodMode,
  type PeriodSelectorModel,
} from "@/shared/reporting/period-selector-model";

type PeriodFilterOptions = {
  periodMode: PeriodMode;
  lifetime?: LifetimePreset;
  requestedYears?: YearSpan;
  selectedYear: number;
  selectedMonth: number | null;
  selectedPeriodLabel: string;
  hasPeriodFilter?: boolean;
  minBookingDate: Date | null;
  maxDate: Date;
  offerSpans?: boolean;
  multiYearBounds?: { navigationStart: Date | null; currentDate: Date };
  rollingBounds?: { bookStart: Date | null; currentDate: Date };
  onPeriodChange: (value: string) => void;
};

export function getPeriodFilterControls({
  periodMode,
  requestedYears,
  lifetime,
  selectedYear,
  selectedMonth,
  selectedPeriodLabel,
  hasPeriodFilter = true,
  minBookingDate,
  maxDate,
  rollingBounds,
  multiYearBounds,
  offerSpans = false,
  onPeriodChange,
}: PeriodFilterOptions) {
  const calendar = buildPeriodSelectorModel({
    selectedGranularity: periodMode === "year" ? "year" : "month",
    selectedYear,
    selectedMonth,
    minBookingDate,
    maxDate,
  });
  // A ledger can offer different dates for calendar periods and 12 Months.
  const rolling =
    rollingBounds &&
    buildPeriodSelectorModel({
      selectedGranularity: "rolling",
      selectedYear,
      selectedMonth,
      minBookingDate: rollingBounds.bookStart,
      maxDate: rollingBounds.currentDate,
    });
  // Multi-year links have complete-year bounds until the user chooses a calendar mode.
  const multiYear =
    periodMode === "multi-year" || offerSpans
      ? buildPeriodSelectorModel({
          selectedGranularity: "multi-year",
          selectedYear,
          selectedMonth,
          minBookingDate: multiYearBounds
            ? multiYearBounds.navigationStart
            : minBookingDate,
          maxDate: multiYearBounds?.currentDate ?? maxDate,
        })
      : undefined;
  const active =
    periodMode === "rolling" && rolling
      ? rolling
      : periodMode === "multi-year" && multiYear
        ? multiYear
        : calendar;

  return {
    periodMode,
    offerSpans,
    selectedPeriodLabel,
    canGoToPreviousPeriod:
      !lifetime && hasPeriodFilter && active.canGoToPreviousPeriod,
    canGoToNextPeriod: !lifetime && hasPeriodFilter && active.canGoToNextPeriod,
    onPeriodStep(step: -1 | 1) {
      if (!hasPeriodFilter || lifetime) return;
      const value = getPeriodStepValue({
        ...active,
        selectedYear,
        requestedYears,
        step,
      });
      if (value) onPeriodChange(value);
    },
    ...getCalendarPickerProps(calendar, periodMode, hasPeriodFilter),
    multiYear: multiYear && {
      requestedYears,
      lifetime,
      selectLifetime(kind: LifetimePreset) {
        if (kind === "all-time" || multiYear.minYear <= multiYear.maxYear)
          onPeriodChange(kind);
      },
      noCompleteYears: multiYear.minYear > multiYear.maxYear,
      latest: formatMonthPeriodValue(multiYear.maxYear, 0) + "-01",
      selectPreset(years: YearSpan) {
        if (multiYear.minYear <= multiYear.maxYear)
          onPeriodChange(`last-${years}-years`);
      },
      minYearPickerDate: multiYear.minYearPickerDate,
      maxYearPickerDate: multiYear.maxYearPickerDate,
      selectedYearValue: requestedYears
        ? formatMonthPeriodValue(selectedYear, 0) + "-01"
        : null,
    },
    rolling:
      rolling &&
      getRollingPickerProps(
        rolling,
        periodMode === "rolling"
          ? formatMonthPeriodValue(selectedYear, active.selectedMonth) + "-01"
          : null,
      ),
    onMonthPickerChange(
      nextValue: string | null,
      mode: "month" | "rolling" = "month",
    ) {
      const value = getMonthPickerValue(nextValue, mode);
      if (value) onPeriodChange(value);
    },
    onYearPickerChange(
      nextValue: string | null,
      mode: "year" | "multi-year" = "year",
      span = requestedYears,
    ) {
      const value = getYearPickerValue(
        nextValue,
        mode === "multi-year" ? span : undefined,
      );
      if (value) onPeriodChange(value);
    },
  };
}

function getCalendarPickerProps(
  calendar: PeriodSelectorModel,
  periodMode: PeriodMode,
  hasPeriodFilter: boolean,
) {
  // A linked period can predate the book or the ledger's first booking.
  // Only limit the page shown when browsing, keeping the applied value intact.
  const selected = fromMonthIndex(calendar.selectedMonthIndex);
  const page = fromMonthIndex(
    Math.max(
      calendar.minMonthIndex,
      Math.min(calendar.selectedMonthIndex, calendar.maxMonthIndex),
    ),
  );
  return {
    selectedMonthValue:
      hasPeriodFilter && periodMode === "month"
        ? formatMonthPeriodValue(selected.year, selected.month) + "-01"
        : null,
    selectedYearValue:
      hasPeriodFilter && periodMode === "year"
        ? formatMonthPeriodValue(selected.year, 0) + "-01"
        : null,
    monthPickerDefaultValue:
      formatMonthPeriodValue(page.year, page.month) + "-01",
    yearPickerDefaultValue: formatMonthPeriodValue(page.year, 0) + "-01",
    minMonthPickerDate: calendar.minMonthPickerDate,
    maxMonthPickerDate: calendar.maxMonthPickerDate,
    minYearPickerDate: calendar.minYearPickerDate,
    maxYearPickerDate: calendar.maxYearPickerDate,
  };
}

function getRollingPickerProps(
  model: PeriodSelectorModel,
  value: string | null,
) {
  const latest = fromMonthIndex(model.maxMonthIndex);
  return {
    noClosedMonths: model.minMonthIndex > model.maxMonthIndex,
    value,
    defaultValue: formatMonthPeriodValue(latest.year, latest.month) + "-01",
    bookStart: model.bookStart,
    minDate: model.minMonthPickerDate,
    maxDate: model.maxMonthPickerDate,
  };
}
