import { fromUtcPlainDate, toUtcPlainDate } from "@/shared/temporal-adapters";
import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type YearSpan,
  multiYearLabel,
  multiYearPeriod,
  parseMultiYearPeriod,
  resolveMultiYearRange,
} from "@/shared/reporting/multi-year-period";
import {
  formatMonthPeriodValue,
  parseRollingPeriod,
  resolveRollingEnd,
} from "@/shared/reporting/period";
import {
  buildPeriodSelectorModel,
  getMonthPickerValue,
  getPeriodModeChangeValue,
  getPeriodStepValue,
  getYearPickerValue,
  type PeriodMode,
} from "@/shared/reporting/period-selector-model";
import type { UserLocale } from "@/user-locale";
import type { PeriodFilterActionProps } from "./period-filter-action";

type PeriodSelection = {
  value: string;
  granularity: PeriodMode;
  year: number;
  month: number | null;
  label: string;
  requestedYears?: YearSpan;
};

type ExplicitPeriodFilterOptions = {
  available: boolean;
  period: string | undefined;
  defaultPeriod?: string;
  locale: UserLocale;
  parsePeriod: (
    value: string | undefined,
    locale: UserLocale,
    bookStart?: Date | null,
  ) => PeriodSelection | null;
  clampPeriod: (args: {
    selectedPeriod: PeriodSelection;
    minBookingDate: Date | null;
    maxDate: Date;
  }) => string;
  clampMinDate: Date | null;
  navigationMinDate: Date | null;
  maxDate: Date;
  currentDate?: Date;
  allowClear: boolean;
  onPeriodChange: (value: string | undefined) => void;
};

// Empty years before a balance account's first booking remain in the
// selected range. Its first active year only limits browsing end years.
function multiYearNavigationStart(
  bookStart: Date | null,
  firstBooking: Date | null,
) {
  if (!firstBooking || !bookStart) return bookStart;
  const january = fromUtcPlainDate(
    toUtcPlainDate(firstBooking).with({ month: 1, day: 1 }),
  );
  return january > bookStart ? january : bookStart;
}

export function useExplicitPeriodFilter({
  available,
  period,
  defaultPeriod,
  locale,
  parsePeriod,
  clampPeriod,
  clampMinDate,
  navigationMinDate,
  maxDate,
  currentDate = maxDate,
  allowClear,
  onPeriodChange,
}: ExplicitPeriodFilterOptions) {
  const { t } = useTranslation("calendar");
  const [pickerOpened, setPickerOpened] = useState(false);
  const [unfilteredPeriodMode, setUnfilteredPeriodMode] =
    useState<PeriodMode>("month");
  const selectedPeriod = useMemo<PeriodSelection | null>(() => {
    if (!available) return null;
    const value = period ?? defaultPeriod;
    const pin = value && parseMultiYearPeriod(value);
    if (pin) {
      const { year, multiYear } = resolveMultiYearRange(
        pin,
        currentDate,
        clampMinDate,
      );
      return {
        ...multiYearPeriod(pin.requestedYears, year),
        label: multiYearLabel(year, multiYear.yearCount),
      };
    }
    const raw = parsePeriod(value, locale);
    if (!raw) return null;
    const clamped =
      raw.granularity === "rolling"
        ? resolveRollingEnd(
            parseRollingPeriod(raw.value),
            currentDate,
            clampMinDate,
          ).value
        : clampPeriod({
            selectedPeriod: raw,
            minBookingDate: clampMinDate,
            maxDate,
          });
    return parsePeriod(clamped, locale, clampMinDate);
  }, [
    available,
    period,
    defaultPeriod,
    currentDate,
    clampMinDate,
    parsePeriod,
    locale,
    clampPeriod,
    maxDate,
  ]);
  const clampedPeriodValue = selectedPeriod?.value;
  const requestedYears = selectedPeriod?.requestedYears;

  useEffect(() => {
    if (selectedPeriod)
      setUnfilteredPeriodMode(
        selectedPeriod.granularity === "rolling" ||
          selectedPeriod.granularity === "multi-year"
          ? "month"
          : selectedPeriod.granularity,
      );
  }, [selectedPeriod]);
  const setPeriodFilter = useCallback(
    (value: string | undefined) => onPeriodChange(value),
    [onPeriodChange],
  );
  useEffect(() => {
    if (
      available &&
      period &&
      clampedPeriodValue &&
      period !== clampedPeriodValue
    ) {
      setPeriodFilter(clampedPeriodValue);
    }
  }, [available, clampedPeriodValue, period, setPeriodFilter]);

  const periodMode = selectedPeriod?.granularity ?? unfilteredPeriodMode;
  const selectedYear = selectedPeriod?.year ?? maxDate.getUTCFullYear();
  const selectedMonth = selectedPeriod?.month ?? maxDate.getUTCMonth();
  const model = useMemo(
    () =>
      buildPeriodSelectorModel({
        selectedGranularity: periodMode,
        selectedYear,
        selectedMonth: periodMode !== "year" ? selectedMonth : null,
        minBookingDate:
          periodMode === "rolling"
            ? clampMinDate
            : periodMode === "multi-year"
              ? multiYearNavigationStart(clampMinDate, navigationMinDate)
              : navigationMinDate,
        maxDate:
          periodMode === "rolling" || periodMode === "multi-year"
            ? currentDate
            : maxDate,
      }),
    [
      clampMinDate,
      currentDate,
      maxDate,
      navigationMinDate,
      periodMode,
      selectedMonth,
      selectedYear,
    ],
  );
  const hasPeriodFilter = available && selectedPeriod != null;
  const monthPickerDefaultValue =
    formatMonthPeriodValue(selectedYear, selectedMonth) + "-01";
  const yearPickerDefaultValue = `${String(selectedYear).padStart(4, "0")}-01-01`;

  const controls: PeriodFilterActionProps = {
    periodMode,
    noClosedMonths:
      periodMode === "rolling" && model.minMonthIndex > model.maxMonthIndex,
    selectedPeriodLabel:
      periodMode === "multi-year"
        ? selectedPeriod?.label
          ? t("reports:periodTotals", { period: selectedPeriod.label })
          : t("noCompleteYears")
        : (selectedPeriod?.label ?? t("all")),
    pickerOpened,
    onPickerOpenedChange: setPickerOpened,
    canGoToPreviousPeriod: hasPeriodFilter && model.canGoToPreviousPeriod,
    canGoToNextPeriod: hasPeriodFilter && model.canGoToNextPeriod,
    onPeriodModeChange: (nextMode) => {
      if (!hasPeriodFilter) {
        if (nextMode === "month" || nextMode === "year") {
          setUnfilteredPeriodMode(nextMode);
        }
        return;
      }
      const value = getPeriodModeChangeValue({
        nextMode,
        periodMode,
        selectedYear,
        selectedYearMaxMonth:
          periodMode === "rolling"
            ? selectedMonth
            : model.selectedYearMonthBounds.maxMonth,
      });
      if (value) setPeriodFilter(value);
    },
    onPeriodStep: (step) => {
      if (!hasPeriodFilter) return;
      setPickerOpened(false);
      const value = getPeriodStepValue({
        ...model,
        step,
        selectedYear,
        requestedYears,
      });
      if (value) setPeriodFilter(value);
    },
    selectedMonthValue: hasPeriodFilter ? monthPickerDefaultValue : null,
    selectedYearValue: hasPeriodFilter ? yearPickerDefaultValue : null,
    monthPickerDefaultValue,
    yearPickerDefaultValue,
    bookStart: model.bookStart,
    minMonthPickerDate: model.minMonthPickerDate,
    maxMonthPickerDate: model.maxMonthPickerDate,
    minYearPickerDate: model.minYearPickerDate,
    maxYearPickerDate: model.maxYearPickerDate,
    onMonthPickerChange: (nextValue) => {
      const value = getMonthPickerValue(nextValue, periodMode);
      if (!value) return;
      setPeriodFilter(value);
      setPickerOpened(false);
    },
    onYearPickerChange: (nextValue) => {
      const value = getYearPickerValue(nextValue, requestedYears);
      if (!value) return;
      setPeriodFilter(value);
      setPickerOpened(false);
    },
    ...(allowClear
      ? {
          clearFilterDisabled: !hasPeriodFilter,
          onClearFilter: () => {
            setPickerOpened(false);
            setPeriodFilter(undefined);
          },
        }
      : {}),
  };

  return { selectedPeriod, hasPeriodFilter, setPeriodFilter, controls };
}
