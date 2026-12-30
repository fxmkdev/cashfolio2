import type { HistoryRequestProps } from "./use-report-history";
import type { ReportHistoryBatch } from "./monthly-history";
import type {
  HistoryScopedMetric,
  HistoryScopeSelection,
  HistoryViewSelection,
} from "@/shared/reporting/history-scope";
import { isAreaHistoryMetric } from "@/shared/reporting/history-metric";
import { buildPeriodDisplay } from "@/shared/reporting/period-display";
import { toUtcPlainDate } from "@/shared/temporal-adapters";

type Overview = HistoryRequestProps["overview"];

export function annualHistoryWindow(overview: Overview) {
  const end = toUtcPlainDate(new Date(overview.periodDateRange.to));
  return {
    granularity: "year" as const,
    annualReport: true as const,
    overviewRevision: overview.bookRevision,
    before: String(end.add({ days: 1 }).year),
    pageSize: overview.multiYear!.yearCount,
  };
}

const scopedMetrics = [
  "income",
  "expenses",
  "cashFlow",
  "gainsLosses",
  "netWorth",
] as const;

export function matchesAnnualHistory(
  overview: Overview,
  batch: ReportHistoryBatch,
  metric?: HistoryScopedMetric,
  scope?: HistoryScopeSelection,
) {
  const { periodDateRange, multiYear, bookRevision, referenceCurrency } =
    overview;
  const start = toUtcPlainDate(new Date(periodDateRange.from));
  if (
    !bookRevision ||
    batch.revision !== bookRevision ||
    batch.referenceCurrency !== referenceCurrency ||
    !multiYear?.yearCount ||
    batch.points.length !== multiYear.yearCount ||
    start.dayOfYear !== 1 ||
    start
      .add({ years: multiYear.yearCount })
      .subtract({ days: 1 })
      .toString() !== periodDateRange.to.slice(0, 10) ||
    !scopedMetrics.every(
      (key) => batch.scopeSelection[key] === (key === metric ? scope : "total"),
    ) ||
    (metric &&
      !batch.scopeOptions[metric].some((option) => option.value === scope))
  )
    return false;
  return batch.points.every((point, index) => {
    const year = start.add({ years: index });
    const close = year.with({ month: 12, day: 31 }).toString();
    return (
      point.periodValue === String(year.year) &&
      (point.periodEndDate === close ||
        point.periodEndDate === `${close}T00:00:00.000Z`) &&
      (!point.incomplete || !!point.valuation)
    );
  });
}

export function annualSummary(
  overview: Overview,
  points: ReportHistoryBatch["points"],
  { metric, scope }: HistoryViewSelection,
) {
  const last = points[points.length - 1];
  if (isAreaHistoryMetric(metric)) {
    const issue = last.valuation?.[metric];
    return {
      balance: true,
      amount: issue === "unavailable" ? null : last[metric],
      average: null,
      issue,
    };
  }
  const display = buildPeriodDisplay(overview, "annualAverage");
  const { total, value, issue } = display.flow(metric, scope);
  return {
    balance: false,
    amount: value === null ? null : total,
    average: display.unit === "annualAverage" ? value : null,
    issue,
  };
}
