import type { TFunction } from "i18next";
import { Temporal } from "@/shared/temporal";
import {
  isAreaHistoryMetric,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import { yearlyComparisons } from "@/shared/reporting/yearly-comparisons";
import type { HistoryRequestProps } from "./use-report-history";

export type Lookback = "6M" | "1Y" | "3Y" | "5Y" | "10Y" | "All";
type Overview = HistoryRequestProps["overview"];

export function contextCount(overview: Overview, metric: HistoryMetric) {
  // Explicit calendar periods start at year 1000. Earlier dates use lifetime pins.
  const first = Temporal.PlainDate.from(
    overview.minBookingDate < "1000-01-01"
      ? "1000-01-01"
      : overview.minBookingDate.slice(0, 10),
  );
  const last = Temporal.PlainDate.from(
    overview.periodDateRange.to.slice(0, 10),
  );
  if (overview.selectedGranularity === "month") {
    return (
      first
        .toPlainYearMonth()
        .until(last.toPlainYearMonth(), { largestUnit: "months" }).months + 1
    );
  }
  // At most the first two candidate windows can predate book opening
  // (a rolling year ending during the following year can still start too early).
  const prior = last.year - first.year;
  const covered = Math.max(0, prior - 2);
  const oldest = yearlyComparisons(
    last.toString(),
    overview.selectedGranularity === "rolling",
    first.toString(),
    covered,
    prior - covered,
  );
  return (
    1 +
    covered +
    oldest.filter(
      ({ from }) => isAreaHistoryMetric(metric) || from >= first.toString(),
    ).length
  );
}

export function rangePresets(monthly: boolean, count: number, t: TFunction) {
  const spans: { value: Lookback; size: number; label: string }[] = monthly
    ? [
        { value: "6M", size: 6, label: t("chart:sixMonths") },
        { value: "1Y", size: 12, label: t("chart:oneYear") },
        { value: "3Y", size: 36, label: t("chart:threeYears") },
        { value: "5Y", size: 60, label: t("chart:fiveYears") },
      ]
    : [
        { value: "3Y", size: 3, label: t("chart:threeYears") },
        { value: "5Y", size: 5, label: t("chart:fiveYears") },
        { value: "10Y", size: 10, label: t("chart:tenYears") },
      ];
  return [
    ...spans.filter(({ size }) => size < count),
    { value: "All" as const, size: count, label: t("chart:all") },
  ];
}
