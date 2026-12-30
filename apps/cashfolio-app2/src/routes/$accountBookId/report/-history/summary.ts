import type { TFunction } from "i18next";
import type { ConversionIssue } from "@/shared/reporting/period-display";
import { moneyDivide, moneySum, toMoneyNumber } from "@/shared/money";
import {
  isAreaHistoryMetric,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import type { HistoryScopeOption } from "@/shared/reporting/history-scope";
import { toUtcPlainDate } from "@/shared/temporal-adapters";
import type { PeriodHistoryPoint } from "@/server/period-history";
import type { ReportPageViewProps } from "../-page-view";

type Overview = ReportPageViewProps["overview"];

export function formatHistoryActual(
  value: number,
  issue: ConversionIssue | undefined,
  currency: Intl.NumberFormat,
  t: TFunction<string>,
) {
  if (issue === "unavailable") return "— · " + t("reports:valuationMissing");
  const amount = currency.format(value);
  return issue ? [amount, t("reports:partialData")].join(" · ") : amount;
}

function monthlyAverage(
  overview: Pick<Overview, "minBookingDate" | "periodDateRange">,
  points: PeriodHistoryPoint[],
  metric: HistoryMetric,
  earlierPoints: PeriodHistoryPoint[],
) {
  // A yearly report can start on the first of the book's partial opening month.
  const { from } = overview.periodDateRange;
  const start = (
    from > overview.minBookingDate ? from : overview.minBookingDate
  ).slice(0, 10);
  const completeBars = points.filter((point) => {
    const end = toUtcPlainDate(new Date(point.periodEndDate));
    return (
      end.day === end.daysInMonth && end.with({ day: 1 }).toString() >= start
    );
  });
  // The earlier range contains only complete months, including zero months.
  const complete = [...earlierPoints, ...completeBars];
  const count = complete.length;
  return {
    count,
    average: count
      ? toMoneyNumber(
          moneyDivide(moneySum(complete.map((point) => point[metric])), count),
        )
      : null,
  };
}

export function historySummary(
  overview: Overview,
  points: PeriodHistoryPoint[],
  metric: HistoryMetric,
  option?: HistoryScopeOption,
  earlierPoints: PeriodHistoryPoint[] = [],
) {
  if (isAreaHistoryMetric(metric)) {
    return {
      closingBalance: points[points.length - 1][metric],
      issue: undefined,
    } as const;
  }
  let total = overview.stats[metric];
  if (option && option.value !== "total") {
    if (metric === "gainsLosses") {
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
  const issue = overview.flowValuation?.[metric]?.[option?.value ?? "total"];
  return {
    total,
    issue,
    ...monthlyAverage(overview, points, metric, earlierPoints),
  };
}
