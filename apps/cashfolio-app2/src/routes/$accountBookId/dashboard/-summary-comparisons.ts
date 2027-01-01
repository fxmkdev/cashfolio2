import type { ReportDisplay } from "./-display";
import type {
  FlowComparisonMode,
  ComparisonPeriod,
} from "@/shared/reporting/comparison-calendar";
import {
  COMPARISON_MONTHS,
  flowComparisonPeriods,
} from "@/shared/reporting/comparison-periods";
import { COMPARISON_YEARS } from "@/shared/reporting/yearly-comparisons";
import { Temporal } from "@/shared/temporal";
import type { TFunction } from "i18next";
import {
  isAreaHistoryMetric,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import type { PeriodHistoryPoint } from "@/server/period-history";
import type { ReportPageViewProps } from "./-page-view";
import {
  comparisonAverage,
  createChangeFormatter,
  priorWindows,
} from "./-history/yearly-history";

export function flowCaption(
  mode: FlowComparisonMode,
  periods: ComparisonPeriod[],
  monthly: boolean,
  dates: Intl.DateTimeFormat,
  t: TFunction<string>,
) {
  const count = periods.length;
  if (mode === "average") {
    if (!count) return t("reports:insufficientAverage");
    return monthly
      ? t("reports:comparisonMonths", { count })
      : t("reports:yearlyAverage", { count });
  }
  const previous = periods.at(-1);
  if (!previous) return t("reports:insufficientPrevious");
  return t("reports:comparedWith", {
    baseline: dates.formatRange(new Date(previous.from), new Date(previous.to)),
  });
}

function averageRange(
  overview: ReportPageViewProps["overview"],
  periods: ComparisonPeriod[],
  locale: string,
  t: TFunction<string>,
) {
  const { selectedGranularity, periodDateRange } = overview;
  const last = periods[periods.length - 1];
  const range = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    year: "numeric",
    month: selectedGranularity === "year" ? undefined : "short",
  }).formatRange(new Date(periods[0].from), new Date(last.to));

  const end = Temporal.PlainDate.from(periodDateRange.to.slice(0, 10));
  if (selectedGranularity === "month" && end.day < end.daysInMonth) {
    const capped = periods.some(
      ({ to }) => Temporal.PlainDate.from(to).day < end.day,
    );
    const values = { range, day: end.day };
    return capped
      ? t("reports:comparisonThroughDayCapped", values)
      : t("reports:comparisonThroughDay", values);
  }
  if (selectedGranularity === "year" && end.dayOfYear < end.daysInYear) {
    // A February 29 report compares through February 28 in the prior three years.
    const date = new Intl.DateTimeFormat(locale, {
      timeZone: "UTC",
      month: "short",
      day: "numeric",
    }).format(new Date(last.to));
    return t("reports:comparisonThroughDate", { range, date });
  }
  return range;
}

function comparisonDetails(
  overview: ReportPageViewProps["overview"],
  mode: FlowComparisonMode,
  periods: ComparisonPeriod[],
  close: string | undefined,
  locale: string,
  t: TFunction<string>,
) {
  const dates = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    dateStyle: "medium",
  });
  const closingDate = close && dates.format(new Date(close));
  const caption = flowCaption(
    mode,
    periods,
    overview.selectedGranularity === "month",
    dates,
    t,
  );
  return {
    caption:
      mode === "average" && periods.length
        ? `${caption} · ${averageRange(overview, periods, locale, t)}`
        : caption,
    explanation:
      mode === "average"
        ? t("reports:comparisonAverage", {
            limit:
              overview.selectedGranularity === "month"
                ? COMPARISON_MONTHS
                : COMPARISON_YEARS,
          })
        : mode === "previous"
          ? t("reports:comparisonPrevious")
          : t("reports:comparisonSelected"),
    ranges: periods.map(({ from, to }) =>
      dates.formatRange(new Date(from), new Date(to)),
    ),
    closingDate,
    closingCaption: closingDate
      ? t("reports:comparedWith", { baseline: closingDate })
      : undefined,
  };
}

export function summaryComparisons(
  overview: ReportPageViewProps["overview"],
  mode: FlowComparisonMode,
  points: PeriodHistoryPoint[],
  currencyFormatter: Intl.NumberFormat,
  t: TFunction<string>,
  display?: Pick<ReportDisplay, "divisor" | "overDuration">,
) {
  const compared = comparisonValues(
    overview,
    mode,
    points,
    currencyFormatter.resolvedOptions().locale,
    t,
  );
  const formatChange = createChangeFormatter(
    currencyFormatter,
    display?.overDuration,
  );
  const { stats } = overview;
  const balances = {
    assets: stats.endOfPeriodAssets,
    liabilities: stats.endOfPeriodLiabilities,
    netWorth: stats.endOfPeriodNetWorth,
  };
  return {
    ...compared,
    change(
      metric: HistoryMetric,
      precision: "standard" | "rounded" = "standard",
    ) {
      if (metric === "cashFlow" && !overview.hasCashAccounts) return undefined;
      const baseline = compared.baseline(metric);
      if (isAreaHistoryMetric(metric)) {
        return baseline !== null
          ? formatChange(balances[metric], baseline, 1, precision)
          : "—";
      }
      const issue = overview.flowValuation?.[metric]?.total;
      if (issue === "unavailable") return undefined;
      if (baseline === null) return "—";
      return (
        formatChange(stats[metric], baseline, display?.divisor, precision) +
        (issue ? " ⚠" : "")
      );
    },
  };
}

export function comparisonValues(
  overview: ReportPageViewProps["overview"],
  mode: FlowComparisonMode,
  points: PeriodHistoryPoint[],
  locale: string,
  t: TFunction<string>,
) {
  const windows = priorWindows(overview, points.length, mode);
  const periods = flowComparisonPeriods(windows, overview.minBookingDate, mode);
  const flows = points.slice(points.length - periods.length);
  const close = points.at(-1);
  return {
    incomplete: Boolean(
      close?.incomplete?.balances ||
      flows.some((point) => point.incomplete?.flows),
    ),
    ...comparisonDetails(
      overview,
      mode,
      periods,
      close && windows.at(-1)?.to,
      locale,
      t,
    ),
    baselineIssue(metric: HistoryMetric) {
      if (isAreaHistoryMetric(metric)) return close?.valuation?.[metric];
      const issues = flows.map((point) => point.valuation?.[metric]);
      return issues.includes("unavailable")
        ? ("unavailable" as const)
        : issues.find(Boolean);
    },
    baseline(metric: HistoryMetric) {
      if (isAreaHistoryMetric(metric)) return close?.[metric] ?? null;
      return mode === "average"
        ? comparisonAverage(flows, metric)
        : (flows.at(-1)?.[metric] ?? null);
    },
  };
}
