import { rangeValue } from "@/shared/reporting/calendar-range";
import { Temporal } from "@/shared/temporal";
import { getSelectedExplicitPeriodValue } from "@/shared/reporting/period";

export function getReportDetailPeriods(
  overview: Parameters<typeof getSelectedExplicitPeriodValue>[0] & {
    minBookingDate?: string | null;
    periodDateRange: { from: string; to: string };
  },
) {
  const original = getSelectedExplicitPeriodValue(overview);
  const { from, to } = overview.periodDateRange;
  const opening = overview.minBookingDate?.slice(0, 10);
  const start =
    opening && opening > from.slice(0, 10) ? opening : from.slice(0, 10);
  if (start > to.slice(0, 10)) {
    return {
      ledger: undefined,
      reconciliation: undefined,
      transaction: () => undefined,
    };
  }
  const first = Temporal.PlainDate.from(start);
  const last = Temporal.PlainDate.from(to.slice(0, 10));
  const year = overview.selectedGranularity === "year";
  const clip =
    (year || overview.selectedGranularity === "month") &&
    (first.day !== 1 ||
      last.day !== last.daysInMonth ||
      (year && (first.month !== 1 || last.month !== 12)));
  const pin = clip
    ? rangeValue(year ? "years" : "months", first, last)
    : original;
  return {
    ledger: pin,
    reconciliation: pin,
    transaction: (date: string) =>
      date.slice(0, 10) >= start && date.slice(0, 10) <= to.slice(0, 10)
        ? pin
        : date.slice(0, 7),
  };
}
