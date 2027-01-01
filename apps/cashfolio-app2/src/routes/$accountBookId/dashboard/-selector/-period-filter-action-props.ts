import { useTranslation } from "react-i18next";
import { getReportPeriodLabel } from "./-period-label";
import type { PeriodFilterActionProps } from "@/components/period-filter/period-filter-action";
import type { getPeriodOverview } from "@/server/period";
import { getPeriodFilterControls } from "@/components/period-filter/period-filter-controls";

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
  const minBookingDate = overview.minBookingDate
    ? new Date(overview.minBookingDate)
    : null;
  const maxDate = new Date(overview.maxDate);

  return getPeriodFilterControls({
    report: true,
    range:
      overview.multiYear && "pin" in overview.multiYear
        ? overview.multiYear.pin
        : undefined,
    lifetime: overview.multiYear?.lifetime,
    periodMode: overview.selectedGranularity,
    requestedYears: overview.multiYear?.requestedYears,
    selectedYear: overview.selectedYear,
    selectedMonth: overview.selectedMonth,
    selectedPeriodLabel: getReportPeriodLabel(
      overview.selectedPeriodLabel,
      t,
      !!overview.multiYear,
      overview.multiYear?.lifetime === "all-time",
    ),
    minBookingDate,
    maxDate,
    onPeriodChange,
  });
}
