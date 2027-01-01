import type { TFunction } from "i18next";
const metrics = [
  "totalReturn",
  "savings",
  "cashFlow",
  "income",
  "expenses",
  "gainsLosses",
  "assets",
  "liabilities",
  "netWorth",
] as const;
export type HistoryMetric = (typeof metrics)[number];

export const DEFAULT_HISTORY_METRIC: HistoryMetric = "totalReturn";
export function historyMetricOptions(t: TFunction<string>) {
  return [
    { value: "totalReturn", label: t("reports:totalReturn") },
    { value: "savings", label: t("reports:savings") },
    { value: "cashFlow", label: t("reports:cashFlow") },
    { value: "income", label: t("reports:income") },
    { value: "expenses", label: t("reports:expenses") },
    { value: "gainsLosses", label: t("reports:gainLoss") },
    { value: "assets", label: t("reports:assets") },
    { value: "liabilities", label: t("reports:liabilities") },
    { value: "netWorth", label: t("reports:netWorth") },
  ] satisfies Array<{ value: HistoryMetric; label: string }>;
}

export function getHistoryMetricLabel(
  metric: HistoryMetric,
  t: TFunction<string>,
) {
  const option = historyMetricOptions(t).find((o) => o.value === metric);
  if (!option) throw new Error("Unsupported history metric: " + metric);
  return option.label;
}
export function isHistoryMetric(value: unknown): value is HistoryMetric {
  return metrics.some((metric) => metric === value);
}

const AREA_HISTORY_METRICS = ["assets", "liabilities", "netWorth"] as const;
export type AreaHistoryMetric = (typeof AREA_HISTORY_METRICS)[number];

export function isAreaHistoryMetric(
  metric: HistoryMetric,
): metric is AreaHistoryMetric {
  return (AREA_HISTORY_METRICS as readonly string[]).includes(metric);
}

export function rollingWindowSize(mode: "month" | "year") {
  return mode === "year" ? 5 : 12;
}
