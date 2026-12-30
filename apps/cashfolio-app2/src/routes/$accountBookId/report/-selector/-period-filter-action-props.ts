import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { getReportPeriodLabel } from "./-period-label";
import type { PeriodFilterActionProps } from "@/components/period-filter/period-filter-action";
import type { getPeriodOverview } from "@/server/period";
import { formatMonthPeriodValue } from "@/shared/reporting/period";
import {
  buildPeriodSelectorModel,
  getMonthPickerValue,
  getPeriodModeChangeValue,
  getPeriodStepValue,
  getYearPickerValue,
} from "./-selector-model";

type PeriodOverview = Awaited<ReturnType<typeof getPeriodOverview>>;

export function useReportPeriodFilterActionProps(args: {
  overview: Pick<
    PeriodOverview,
    | "multiYear"
    | "selectedGranularity"
    | "selectedYear"
    | "selectedMonth"
    | "selectedPeriodLabel"
    | "maxDate"
  > & { minBookingDate: string | null };
  onPeriodChange: (nextPeriodValue: string) => void;
}): PeriodFilterActionProps {
  const { overview, onPeriodChange } = args;
  const { t } = useTranslation();
  const [pickerOpened, setPickerOpened] = useState(false);
  const periodSelectorModel = useMemo(
    () =>
      buildPeriodSelectorModel({
        selectedGranularity: overview.selectedGranularity,
        selectedYear: overview.selectedYear,
        selectedMonth: overview.selectedMonth,
        minBookingDate: overview.minBookingDate
          ? new Date(overview.minBookingDate)
          : null,
        maxDate: new Date(overview.maxDate),
      }),
    [
      overview.maxDate,
      overview.minBookingDate,
      overview.selectedGranularity,
      overview.selectedMonth,
      overview.selectedYear,
    ],
  );
  const periodMode = periodSelectorModel.periodMode;
  const selectedMonthValue =
    formatMonthPeriodValue(
      overview.selectedYear,
      periodSelectorModel.selectedMonth,
    ) + "-01";
  const selectedYearValue = `${String(overview.selectedYear).padStart(4, "0")}-01-01`;

  return {
    allowRolling: true,
    noClosedMonths:
      !overview.multiYear && overview.selectedPeriodLabel === null,
    selectedPeriodLabel: getReportPeriodLabel(
      overview.selectedPeriodLabel,
      t,
      !!overview.multiYear,
    ),
    periodMode,
    pickerOpened,
    onPickerOpenedChange: setPickerOpened,
    canGoToPreviousPeriod: periodSelectorModel.canGoToPreviousPeriod,
    canGoToNextPeriod: periodSelectorModel.canGoToNextPeriod,
    onPeriodModeChange: (nextMode) => {
      const nextPeriodValue = getPeriodModeChangeValue({
        nextMode,
        periodMode,
        selectedYear: overview.selectedYear,
        selectedYearMaxMonth:
          periodMode === "rolling"
            ? periodSelectorModel.selectedMonth
            : periodSelectorModel.selectedYearMonthBounds.maxMonth,
      });
      if (nextPeriodValue) {
        onPeriodChange(nextPeriodValue);
      }
    },
    onPeriodStep: (step) => {
      setPickerOpened(false);
      const nextPeriodValue = getPeriodStepValue({
        periodMode,
        step,
        requestedYears: overview.multiYear?.requestedYears,
        selectedMonthIndex: periodSelectorModel.selectedMonthIndex,
        minMonthIndex: periodSelectorModel.minMonthIndex,
        maxMonthIndex: periodSelectorModel.maxMonthIndex,
        selectedYear: overview.selectedYear,
        minYear: periodSelectorModel.minYear,
        maxYear: periodSelectorModel.maxYear,
      });
      if (nextPeriodValue) {
        onPeriodChange(nextPeriodValue);
      }
    },
    selectedMonthValue,
    selectedYearValue,
    monthPickerDefaultValue: selectedMonthValue,
    yearPickerDefaultValue: selectedYearValue,
    bookStart: periodSelectorModel.bookStart,
    minMonthPickerDate: periodSelectorModel.minMonthPickerDate,
    maxMonthPickerDate: periodSelectorModel.maxMonthPickerDate,
    minYearPickerDate: periodSelectorModel.minYearPickerDate,
    maxYearPickerDate: periodSelectorModel.maxYearPickerDate,
    onMonthPickerChange: (nextValue) => {
      const nextPeriodValue = getMonthPickerValue(nextValue, periodMode);
      if (!nextPeriodValue) {
        return;
      }
      onPeriodChange(nextPeriodValue);
      setPickerOpened(false);
    },
    onYearPickerChange: (nextValue) => {
      const nextPeriodValue = getYearPickerValue(
        nextValue,
        overview.multiYear?.requestedYears,
      );
      if (!nextPeriodValue) {
        return;
      }
      onPeriodChange(nextPeriodValue);
      setPickerOpened(false);
    },
  };
}
