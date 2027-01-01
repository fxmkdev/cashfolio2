import { reportAmount } from "../-amount-format";
import type { TFunction } from "i18next";
import type { ConversionIssue } from "@/shared/reporting/period-display";
import {
  isAreaHistoryMetric,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import type { HistoryScopeOption } from "@/shared/reporting/history-scope";
import type { PeriodHistoryPoint } from "@/server/period-history";
import type { ReportPageViewProps } from "../-page-view";

type Overview = ReportPageViewProps["overview"];

export function formatHistoryActual(
  value: number,
  issue: ConversionIssue | undefined,
  currency: Intl.NumberFormat,
  t: TFunction<string>,
  rounded = false,
) {
  if (issue === "unavailable")
    return ["—", t("reports:valuationMissing")].join(" · ");
  const amount = rounded
    ? reportAmount(currency, value)
    : currency.format(value);
  return issue ? [amount, t("reports:partialData")].join(" · ") : amount;
}

export function historySummary(
  overview: Overview,
  points: PeriodHistoryPoint[],
  metric: HistoryMetric,
  option?: HistoryScopeOption,
) {
  if (isAreaHistoryMetric(metric)) {
    return {
      closingBalance: points[points.length - 1][metric],
      issue: points[points.length - 1].valuation?.[metric],
    } as const;
  }
  let total = overview.stats[metric];
  if (option && option.value !== "total") {
    if (overview.selectedGranularity === "month") {
      // Month overviews omit scoped totals. The final point is the selected month.
      total = points[points.length - 1][metric];
    } else if (metric === "gainsLosses") {
      const grouping = option.grouping ?? "assetClass";
      const nodes = [
        ...overview.accountBreakdownsByGrouping[grouping].gainsLossesBreakdown
          .hierarchy,
      ];
      // A scope present in individual months can cancel out over the full period.
      total = 0;
      while (nodes.length) {
        const node = nodes.pop()!;
        if (node.id === option.value) {
          total = node.totalGainLoss;
          break;
        }
        nodes.push(...node.children);
      }
    } else if (
      metric === "expenses" ||
      metric === "income" ||
      metric === "cashFlow"
    ) {
      total = overview.historyScopeTotals?.[metric][option.value] ?? 0;
    }
  }
  const issue =
    overview.selectedGranularity === "month"
      ? points[points.length - 1].valuation?.[metric]
      : (overview.flowValuation ?? overview.historyFlowValuation)?.[metric]?.[
          option?.value ?? "total"
        ];
  return {
    total,
    issue,
  };
}
