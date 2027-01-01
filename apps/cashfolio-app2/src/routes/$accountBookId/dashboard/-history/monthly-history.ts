import { lineSeries, type HistoryLineModel } from "./line-series";
import { formatHistoryActual } from "./summary";
import type { TFunction } from "i18next";
import { Temporal } from "@/shared/temporal";
import { toUtcPlainDate } from "@/shared/temporal-adapters";
import type {
  PeriodHistoryBatchResponse,
  PeriodHistoryPoint,
} from "@/server/period-history";
import type { UserLocale } from "@/user-locale";
import type {
  AgCartesianChartOptions,
  AgCartesianCrossLineOptions,
} from "ag-charts-community";
import {
  rollingWindowSize,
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
export const AVERAGE_MONTHS = rollingWindowSize("month");

// Only the chart looks back. The report and its comparisons stay on one month.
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

// Only fetch complete months that precede the visible bars. The day after
// the report end falls in the first month excluded from the average.
export function earlierAverageRange({
  periodDateRange,
  minBookingDate,
}: {
  periodDateRange: ReportDates;
  minBookingDate: string;
}): ReportDates | undefined {
  const { first, end } = reportMonths(periodDateRange);
  const start = end
    .add({ days: 1 })
    .with({ day: 1 })
    .subtract({ months: AVERAGE_MONTHS });
  const opening = toUtcPlainDate(new Date(minBookingDate));
  const firstFull =
    opening.day === 1 ? opening : opening.with({ day: 1 }).add({ months: 1 });
  const from =
    Temporal.PlainDate.compare(start, firstFull) < 0 ? firstFull : start;
  const to = first.toPlainDate({ day: 1 }).subtract({ days: 1 });
  if (Temporal.PlainDate.compare(from, to) > 0) return undefined;
  return { from: from.toString(), to: to.toString() };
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
  | "points"
  | "scopeOptions"
  | "scopeSelection"
>;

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

export const MONTHLY_CHART_HEIGHT = 320;

function historyCrossLines(
  average: number | null,
  colors: DashboardChartThemeColors,
): AgCartesianCrossLineOptions[] {
  const crossLines: AgCartesianCrossLineOptions[] = [];
  if (average !== 0) {
    crossLines.push({
      type: "line",
      value: 0,
      stroke: colors.zeroLineColor,
      lineDash: [5, 5],
    });
  }
  if (average !== null) {
    crossLines.push({
      type: "line",
      value: average,
      stroke: colors.chartTextColor,
      strokeWidth: 2,
      lineDash: "dot",
    });
  }
  return crossLines;
}

export function reportHistoryOptions(
  {
    points,
    metric,
    average,
    seriesLabel,
    yearly = false,
    singleMonth = false,
    annual = false,
    annualLabels,
    lines,
    colors,
    currencyFormatter,
    locale,
  }: {
    points: PeriodHistoryPoint[];
    metric: HistoryMetric;
    average: number | null;
    seriesLabel?: string;
    yearly?: boolean;
    singleMonth?: boolean;
    annual?: boolean;
    annualLabels?: string[];
    lines?: HistoryLineModel;
    colors: DashboardChartThemeColors;
    currencyFormatter: Intl.NumberFormat;
    locale: UserLocale;
  },
  t: TFunction<string>,
): AgCartesianChartOptions {
  const category = new Intl.DateTimeFormat(locale, {
    month:
      !yearly || points.at(-1)?.periodValue.startsWith("12m-")
        ? "short"
        : undefined,
    year: yearly ? "numeric" : undefined,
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
    selectedPeriod:
      singleMonth || (yearly && !annual)
        ? points.at(-1)?.periodValue
        : undefined,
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
  if (yearly && !annual && series.type === "bar") {
    series.tooltip = {
      renderer: ({ datum }: { datum: PeriodHistoryPoint }) => ({
        heading: datum.periodLabel,
        data: [
          {
            label: context.flowSeriesLabel,
            value: formatHistoryActual(
              datum[metric],
              datum.valuation?.[metric],
              currencyFormatter,
              t,
            ),
          },
        ],
      }),
    };
  }
  return {
    data: points.map((point, index) => {
      const periodMetricDate = new Date(point.periodEndDate);
      return {
        ...point,
        ...lines?.rows[index],
        ...(point.valuation?.[metric] === "unavailable" && { [metric]: null }),
        periodMetricDate,
        [args.categoryKey]:
          annualLabels?.[index] ?? category.format(periodMetricDate),
      };
    }),
    height: MONTHLY_CHART_HEIGHT,
    background: { visible: false },
    theme: { params: dashboardThemeParams(colors) },
    legend: lines ? { enabled: true, toggleSeries: false } : { enabled: false },
    ...(lines && { tooltip: { mode: "shared" as const } }),
    axes: {
      x: { type: "category" },
      y: {
        type: "number",
        // The trailing average can lie beyond every visible bar.
        preferredMin: average !== null && average < 0 ? average : undefined,
        preferredMax: average !== null && average > 0 ? average : undefined,
        label: { formatter: ({ value }) => compact.format(value) },
        crossLines: historyCrossLines(average, colors),
      },
    },
    series: [
      series,
      ...(lines ? lineSeries(lines, args.categoryKey, colors) : []),
    ],
  };
}
