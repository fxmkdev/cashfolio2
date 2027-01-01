import type {
  HistoryScopeOption,
  HistoryViewSelection,
} from "@/shared/reporting/history-scope";

export type BreakdownMetric =
  "income" | "expenses" | "gainsLosses" | "assets" | "liabilities";
export type HistoryDestination = HistoryViewSelection & { label: string };

export function breakdownDestinations(
  metric: BreakdownMetric,
  totalLabel: string,
  options: Record<
    "income" | "expenses" | "gainsLosses" | "netWorth",
    HistoryScopeOption[]
  >,
) {
  const destinations = new Map<string, HistoryDestination>();
  destinations.set("total", { metric, scope: "total", label: totalLabel });
  // Allocation splits groups by sign. Only a real account has a corresponding
  // signed balance series, even when Net Worth has the same group ID.
  const scoped =
    metric === "assets" || metric === "liabilities" ? "netWorth" : metric;
  for (const { value, label, kind } of options[scoped]) {
    if (value === "total") continue;
    if (
      scoped === "netWorth" &&
      (kind !== "account" || value.startsWith("account:virtual:"))
    )
      continue;
    destinations.set(value, { metric: scoped, scope: value, label });
  }
  return destinations;
}
