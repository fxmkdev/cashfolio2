import {
  parseLifetimePeriod,
  type LifetimePreset,
} from "@/shared/reporting/lifetime-period";
import { formatExplicitPeriodSelectionLabel } from "@/shared/reporting/period";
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
  parseRollingPeriod,
  resolveRollingEnd,
} from "@/shared/reporting/period";
import type { PeriodMode } from "@/shared/reporting/period-selector-model";
import { getPeriodFilterControls } from "./period-filter-controls";
import type { UserLocale } from "@/user-locale";
import type { PeriodFilterActionProps } from "./period-filter-action";

type PeriodSelection = {
  value: string;
  granularity: PeriodMode;
  year: number;
  month: number | null;
  label: string;
  requestedYears?: YearSpan;
  lifetime?: LifetimePreset;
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
  const [unfilteredPeriodMode, setUnfilteredPeriodMode] =
    useState<PeriodMode>("month");
  const selectedPeriod = useMemo<PeriodSelection | null>(() => {
    if (!available) return null;
    const value = period ?? defaultPeriod;
    const lifetime = value && parseLifetimePeriod(value);
    if (lifetime)
      return {
        ...lifetime,
        label: formatExplicitPeriodSelectionLabel(
          lifetime,
          locale,
          clampMinDate,
          currentDate,
        ),
      };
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
  const hasPeriodFilter = available && selectedPeriod != null;
  const controls: PeriodFilterActionProps = {
    ...getPeriodFilterControls({
      periodMode,
      selectedYear,
      selectedMonth,
      requestedYears,
      lifetime: selectedPeriod?.lifetime,
      multiYearBounds:
        periodMode === "multi-year"
          ? {
              navigationStart: multiYearNavigationStart(
                clampMinDate,
                navigationMinDate,
              ),
              currentDate,
            }
          : undefined,
      selectedPeriodLabel:
        periodMode === "multi-year"
          ? selectedPeriod?.label
            ? t("reports:periodTotals", { period: selectedPeriod.label })
            : t("noCompleteYears")
          : (selectedPeriod?.label ?? t("all")),
      hasPeriodFilter,
      minBookingDate: navigationMinDate,
      maxDate,
      rollingBounds:
        periodMode === "rolling"
          ? { bookStart: clampMinDate, currentDate }
          : undefined,
      onPeriodChange: setPeriodFilter,
    }),
    ...(allowClear
      ? {
          clearFilterDisabled: !hasPeriodFilter,
          onClearFilter: () => setPeriodFilter(undefined),
        }
      : {}),
  };

  return { selectedPeriod, hasPeriodFilter, setPeriodFilter, controls };
}
