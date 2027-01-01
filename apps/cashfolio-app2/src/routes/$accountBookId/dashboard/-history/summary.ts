import { reportAmount } from "../-amount-format";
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
  rounded = false,
) {
  if (issue === "unavailable") return "— · " + t("reports:valuationMissing");
  const amount = rounded
    ? reportAmount(currency, value)
    : currency.format(value);
  return issue ? [amount, t("reports:partialData")].join(" · ") : amount;
}

function monthlyAverage(
  overview: Pick<
    Overview,
    "minBookingDate" | "periodDateRange" | "selectedGranularity"
  >,
  points: PeriodHistoryPoint[],
  metric: HistoryMetric,
  earlierPoints: PeriodHistoryPoint[],
) {
  // Month charts include earlier points. Only the book opening can clip them.
  const { from } = overview.periodDateRange;
  const start = (
    overview.selectedGranularity === "month" || from < overview.minBookingDate
      ? overview.minBookingDate
      : from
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
    ...monthlyAverage(overview, points, metric, earlierPoints),
  };
}
