import {
  calendarSelection,
  type PeriodMode,
} from "@/shared/reporting/period-selector-model";
import type { LifetimePreset } from "@/shared/reporting/lifetime-period";
import type { YearSpan } from "@/shared/reporting/multi-year-period";
type PeriodFilterOptions = {
  periodMode: PeriodMode;
  range?: string;
  bookStart?: Date | null;
  today?: Date;
  lifetime?: LifetimePreset;
  requestedYears?: YearSpan;
  selectedYear: number;
  selectedMonth: number | null;
  selectedPeriodLabel: string;
  hasPeriodFilter?: boolean;
  minBookingDate: Date | null;
  maxDate: Date;
  report?: boolean;
  onPeriodChange: (value: string) => void;
};

export function getPeriodFilterControls({
  periodMode,
  range,
  bookStart,
  today,
  requestedYears,
  lifetime,
  selectedYear,
  selectedMonth,
  selectedPeriodLabel,
  hasPeriodFilter = true,
  minBookingDate,
  maxDate,
  report = false,
  onPeriodChange,
}: PeriodFilterOptions) {
  const picker = calendarSelection({
    periodMode,
    range,
    report,
    minDate: bookStart ?? minBookingDate,
    navigationStart: minBookingDate,
    maxDate,
    today: today ?? maxDate,
    selectedYear,
    selectedMonth,
    requestedYears,
    lifetime,
    hasPeriodFilter,
  });
  return {
    periodMode,
    selectedPeriodLabel,
    picker,
    onPeriodChange,
    canGoToPreviousPeriod: !!picker.previous,
    canGoToNextPeriod: !!picker.next,
    onPeriodStep(step: -1 | 1) {
      const dest = step === 1 ? picker.next : picker.previous;
      if (dest) onPeriodChange(dest.value);
    },
  };
}
