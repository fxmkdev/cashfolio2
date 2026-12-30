import {
  DEFAULT_PERIOD_VALUE,
  getSelectedExplicitPeriodValue,
} from "@/shared/reporting/period";

export function getReportDetailPeriods(
  overview: Parameters<typeof getSelectedExplicitPeriodValue>[0] & {
    periodDateRange: { from: string; to: string };
  },
  selectedPeriodValue: string,
) {
  const pin = getSelectedExplicitPeriodValue(overview);
  const { from, to } = overview.periodDateRange;
  return {
    ledger: pin,
    reconciliation:
      overview.selectedGranularity === "year" ||
      overview.selectedGranularity === "rolling" ||
      overview.selectedGranularity === "multi-year"
        ? pin
        : selectedPeriodValue === DEFAULT_PERIOD_VALUE
          ? undefined
          : selectedPeriodValue,
    transaction: (date: string) =>
      date >= from && date <= to ? pin : date.slice(0, 7),
  };
}
