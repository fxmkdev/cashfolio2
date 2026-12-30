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
  selectedYear: number;
  selectedMonth: number | null;
  selectedPeriodLabel: string;
  hasPeriodFilter?: boolean;
  minBookingDate: Date | null;
  maxDate: Date;
  rollingBounds?: { bookStart: Date | null; currentDate: Date };
  onPeriodChange: (value: string) => void;
};

export function getPeriodFilterControls({
  periodMode,
  selectedYear,
  selectedMonth,
  selectedPeriodLabel,
  hasPeriodFilter = true,
  minBookingDate,
  maxDate,
  rollingBounds,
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
  const active = periodMode === "rolling" && rolling ? rolling : calendar;

  return {
    periodMode,
    selectedPeriodLabel,
    canGoToPreviousPeriod: hasPeriodFilter && active.canGoToPreviousPeriod,
    canGoToNextPeriod: hasPeriodFilter && active.canGoToNextPeriod,
    onPeriodStep(step: -1 | 1) {
      if (!hasPeriodFilter) return;
      const value = getPeriodStepValue({ ...active, selectedYear, step });
      if (value) onPeriodChange(value);
    },
    ...getCalendarPickerProps(calendar, periodMode, hasPeriodFilter),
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
    onYearPickerChange(nextValue: string | null) {
      const value = getYearPickerValue(nextValue);
      if (value) onPeriodChange(value);
    },
  };
}

function getCalendarPickerProps(
  calendar: PeriodSelectorModel,
  periodMode: PeriodMode,
  hasPeriodFilter: boolean,
) {
  // A rolling end month can fall outside the calendar's selectable dates.
  const calendarDate = fromMonthIndex(
    periodMode === "rolling"
      ? Math.max(
          calendar.minMonthIndex,
          Math.min(calendar.selectedMonthIndex, calendar.maxMonthIndex),
        )
      : calendar.selectedMonthIndex,
  );
  const yearPickerDefaultValue =
    formatMonthPeriodValue(calendarDate.year, 0) + "-01";

  const monthPickerDefaultValue =
    formatMonthPeriodValue(calendarDate.year, calendarDate.month) + "-01";
  return {
    selectedMonthValue:
      hasPeriodFilter && periodMode === "month"
        ? monthPickerDefaultValue
        : null,
    selectedYearValue:
      hasPeriodFilter && periodMode === "year" ? yearPickerDefaultValue : null,
    monthPickerDefaultValue,
    yearPickerDefaultValue,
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
