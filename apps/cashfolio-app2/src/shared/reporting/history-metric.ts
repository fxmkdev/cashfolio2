export type HistoryMetric =
  | "totalReturn"
  | "savings"
  | "cashFlow"
  | "income"
  | "expenses"
  | "gainsLosses"
  | "assets"
  | "liabilities"
  | "netWorth";

export const DEFAULT_HISTORY_METRIC: HistoryMetric = "totalReturn";
export const HISTORY_METRIC_OPTIONS: Array<{
  value: HistoryMetric;
  label: string;
}> = [
  { value: "totalReturn", label: "Total Return" },
  { value: "savings", label: "Savings" },
  { value: "cashFlow", label: "Cash Flow" },
  { value: "income", label: "Income" },
  { value: "expenses", label: "Expenses" },
  { value: "gainsLosses", label: "Gain/Loss" },
  { value: "assets", label: "Assets" },
  { value: "liabilities", label: "Liabilities" },
  { value: "netWorth", label: "Net Worth" },
];

export function getHistoryMetricLabel(metric: HistoryMetric): string {
  const matchedMetric = HISTORY_METRIC_OPTIONS.find(
    (option) => option.value === metric,
  );

  if (matchedMetric) {
    return matchedMetric.label;
  }

  throw new Error(`Unsupported history metric: ${metric}`);
}

export function isHistoryMetric(value: unknown): value is HistoryMetric {
  return HISTORY_METRIC_OPTIONS.some((option) => option.value === value);
}

const AREA_HISTORY_METRICS = ["assets", "liabilities", "netWorth"] as const;
export type AreaHistoryMetric = (typeof AREA_HISTORY_METRICS)[number];

export function isAreaHistoryMetric(
  metric: HistoryMetric,
): metric is AreaHistoryMetric {
  return (AREA_HISTORY_METRICS as readonly string[]).includes(metric);
}
