import type {
  ComparedMetric,
  MetricValue,
  TimelinePoint,
} from "./metric-comparison";
import type { BreakdownDisplay } from "./category-legend";
import { lineSeries, type HistoryLineModel } from "./line-series";
import { formatHistoryActual } from "./summary";
import {
  historyPointIssue,
  monthlyHeading,
  reportOverlap,
  type HistoryCoverage,
} from "./point-navigation";
import type { TFunction } from "i18next";
import { toUtcPlainDate } from "@/shared/temporal-adapters";
import type {
  PeriodHistoryBatchResponse,
  PeriodHistoryPoint,
} from "@/server/period-history";
import type { UserLocale } from "@/user-locale";
import type {
  AgAreaSeriesOptions,
  AgBarSeriesOptions,
  AgCartesianChartOptions,
} from "ag-charts-community";
import {
  getHistoryMetricLabel,
  isAreaHistoryMetric,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import {
  createHistoryAreaSeries,
  createHistoryBarSeries,
} from "@/components/charts/history-series";
import {
  dashboardThemeParams,
  type DashboardChartThemeColors,
} from "@/components/charts/dashboard-chart-theme";

type ReportDates = { from: string; to: string };

// Retain the original scope choices and cache up to a year for a month report.
export function singleMonthHistoryRange({
  periodDateRange,
  minBookingDate,
}: {
  periodDateRange: ReportDates;
  minBookingDate: string;
}): ReportDates {
  const { last } = reportMonths(periodDateRange);
  const first = last
    .subtract({ months: 11 })
    .toPlainDate({ day: 1 })
    .toString();
  return {
    from: first < minBookingDate ? minBookingDate : first,
    to: periodDateRange.to,
  };
}

// The opening month can have a point even when the report closes the day
// before the book opens. That point is not a zero balance or a flow.
export function reportHasStarted({
  periodDateRange,
  minBookingDate,
}: {
  periodDateRange: ReportDates;
  minBookingDate: string;
}) {
  return periodDateRange.to.slice(0, 10) >= minBookingDate.slice(0, 10);
}

function reportMonths(range: ReportDates) {
  const first = toUtcPlainDate(new Date(range.from)).toPlainYearMonth();
  const end = toUtcPlainDate(new Date(range.to));
  const last = end.toPlainYearMonth();
  return {
    first,
    last,
    end,
    count: first.until(last, { largestUnit: "months" }).months + 1,
  };
}

export function reportHistoryWindow({
  periodDateRange,
  currentMonthValue,
}: {
  periodDateRange: ReportDates;
  currentMonthValue: string;
}) {
  const { last, count } = reportMonths(periodDateRange);
  // The cursor is exclusive and cannot point beyond the current month.
  return {
    pageSize: count,
    before:
      last.toString() === currentMonthValue
        ? undefined
        : last.add({ months: 1 }).toString(),
  };
}

export type ReportHistoryBatch = Pick<
  PeriodHistoryBatchResponse,
  | "nextBefore"
  | "freshness"
  | "revision"
  | "referenceCurrency"
  | "scopeOptions"
  | "scopeSelection"
> & {
  points: TimelinePoint[];
  metrics?: (ComparedMetric & { summary?: MetricValue })[];
};

export function matchesReportHistory(
  overview: {
    bookRevision: string | null;
    referenceCurrency: string;
    periodDateRange: ReportDates;
    minBookingDate: string;
  },
  batch: Pick<ReportHistoryBatch, "revision" | "referenceCurrency"> & {
    points: Pick<PeriodHistoryPoint, "periodValue" | "periodEndDate">[];
  },
) {
  if (
    !overview.bookRevision ||
    batch.revision !== overview.bookRevision ||
    batch.referenceCurrency !== overview.referenceCurrency
  )
    return false;

  // A rolling window can advance without an edit to the book. Check every
  // month and its closing date, including a partially completed last month.
  if (!reportHasStarted(overview)) return batch.points.length === 0;
  const { first, end, count } = reportMonths(overview.periodDateRange);
  return (
    batch.points.length === count &&
    batch.points.every((point, index) => {
      const month = first.add({ months: index });
      const close =
        index === count - 1
          ? end
          : month.toPlainDate({ day: month.daysInMonth });
      return (
        point.periodValue === month.toString() &&
        point.periodEndDate.slice(0, 10) === close.toString()
      );
    })
  );
}

function setActualTooltip(
  series: AgAreaSeriesOptions | AgBarSeriesOptions,
  label: string,
  metric: HistoryMetric,
  currencyFormatter: Intl.NumberFormat,
  t: TFunction<string>,
  locale: UserLocale,
  monthlyCoverage?: HistoryCoverage,
  categories?: BreakdownDisplay,
) {
  const tooltipData = (point: PeriodHistoryPoint) => {
    const overlap =
      monthlyCoverage && reportOverlap(point, monthlyCoverage, locale);
    return [
      {
        label,
        value: formatHistoryActual(
          point[metric],
          historyPointIssue(point, metric),
          currencyFormatter,
          t,
        ),
      },
      ...(categories?.series.map(({ key, option }) => {
        const value = categories.rows.get(point.periodValue)![key];
        return {
          label: categories.label(option),
          value: formatHistoryActual(
            value.amount,
            value.issue,
            currencyFormatter,
            t,
          ),
        };
      }) ?? []),
      ...(overlap
        ? [{ label: t("reports:historyReport"), value: overlap }]
        : []),
    ];
  };
  if (series.type === "bar") {
    const heading = monthlyCoverage && monthlyHeading(monthlyCoverage, locale);
    series.tooltip = {
      renderer: ({ datum }: { datum: PeriodHistoryPoint }) => ({
        heading: heading?.(datum) ?? datum.periodLabel,
        data: tooltipData(datum),
      }),
    };
  } else {
    const renderBalance = series.tooltip?.renderer;
    series.tooltip = {
      renderer: (params) => {
        const balance = renderBalance?.(params);
        return {
          ...(typeof balance === "object" && balance),
          data: tooltipData(params.datum),
        };
      },
    };
  }
}

export function reportHistoryOptions(
  {
    points,
    overview,
    metric,
    seriesLabel,
    yearly = false,
    lines,
    categories,
    colors,
    currencyFormatter,
    locale,
  }: {
    points: PeriodHistoryPoint[];
    overview?: HistoryCoverage;
    metric: HistoryMetric;
    seriesLabel?: string;
    yearly?: boolean;
    lines?: HistoryLineModel;
    categories?: BreakdownDisplay;
    colors: DashboardChartThemeColors;
    currencyFormatter: Intl.NumberFormat;
    locale: UserLocale;
  },
  t: TFunction<string>,
): AgCartesianChartOptions {
  const category = new Intl.DateTimeFormat(locale, {
    month: yearly ? undefined : "short",
    year: yearly || points.length > 12 ? "numeric" : undefined,
    timeZone: "UTC",
  });
  const compact = new Intl.NumberFormat(locale, {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const args = {
    currencyFormatter,
    pointDateFormatter: new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeZone: "UTC",
    }),
    categoryKey: yearly ? ("year" as const) : ("month" as const),
  };
  const context = {
    selectedMetricKey: metric,
    flowSeriesLabel: seriesLabel ?? getHistoryMetricLabel(metric, t),
    positiveFillColor: colors.positiveMarkerColor,
    negativeFillColor: colors.negativeMarkerColor,
    neutralFillColor: colors.zeroLineColor,
  };
  const series = isAreaHistoryMetric(metric)
    ? createHistoryAreaSeries(args, context)
    : createHistoryBarSeries(args, context);
  setActualTooltip(
    series,
    context.flowSeriesLabel,
    metric,
    currencyFormatter,
    t,
    locale,
    overview,
    categories,
  );
  const bars =
    categories?.series.length && series.type === "bar"
      ? categories.series.map(
          ({ key, slot, option }) =>
            ({
              ...series,
              stacked: true,
              yKey: key,
              yName: categories.label(option),
              fill: categories.colors[slot],
              itemStyler: undefined,
            }) satisfies AgBarSeriesOptions,
        )
      : [series];
  return {
    data: points.map((point, index) => {
      const periodMetricDate = new Date(point.periodEndDate);
      return {
        ...point,
        ...lines?.rows[index],
        ...(categories &&
          Object.fromEntries(
            categories.series.map(({ key }) => {
              const value = categories.rows.get(point.periodValue)![key];
              return [
                key,
                value.issue === "unavailable" ||
                point.valuation?.[metric] === "unavailable"
                  ? null
                  : value.amount,
              ];
            }),
          )),
        ...(point.valuation?.[metric] === "unavailable" && { [metric]: null }),
        periodMetricDate,
        [args.categoryKey]: category.format(periodMetricDate),
      };
    }),
    padding: { top: 4, right: 8, bottom: 4, left: 4 },
    background: { visible: false },
    theme: { params: dashboardThemeParams(colors) },
    legend: lines ? { enabled: true, toggleSeries: false } : { enabled: false },
    ...(lines && { tooltip: { mode: "shared" as const } }),
    axes: {
      x: { type: "category" },
      y: {
        type: "number",
        label: { formatter: ({ value }) => compact.format(value) },
        crossLines: [
          {
            type: "line",
            value: 0,
            stroke: colors.zeroLineColor,
            lineDash: [5, 5],
          },
        ],
      },
    },
    series: [
      ...bars,
      ...(lines ? lineSeries(lines, args.categoryKey, colors) : []),
    ],
  };
}
