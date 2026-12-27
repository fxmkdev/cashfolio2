import { toUtcPlainDate } from "@/shared/temporal-adapters";
import type { PeriodHistoryPoint } from "@/server/period-history";
import type { UserLocale } from "@/user-locale";
import type { AgCartesianChartOptions } from "ag-charts-community";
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

export function reportHistoryWindow({
  periodDateRange,
  currentMonthValue,
}: {
  periodDateRange: { from: string; to: string };
  currentMonthValue: string;
}) {
  const first = toUtcPlainDate(
    new Date(periodDateRange.from),
  ).toPlainYearMonth();
  const last = toUtcPlainDate(new Date(periodDateRange.to)).toPlainYearMonth();
  // The cursor is exclusive and cannot point beyond the current month.
  return {
    pageSize: first.until(last, { largestUnit: "months" }).months + 1,
    before:
      last.toString() === currentMonthValue
        ? undefined
        : last.add({ months: 1 }).toString(),
  };
}

export const MONTHLY_CHART_HEIGHT = 320;

export function monthlyHistoryOptions({
  points,
  metric,
  colors,
  currencyFormatter,
  locale,
}: {
  points: PeriodHistoryPoint[];
  metric: HistoryMetric;
  colors: DashboardChartThemeColors;
  currencyFormatter: Intl.NumberFormat;
  locale: UserLocale;
}): AgCartesianChartOptions {
  const month = new Intl.DateTimeFormat(locale, {
    month: "short",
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
    monthAxis: true,
  };
  const context = {
    selectedMetricKey: metric,
    flowSeriesLabel: getHistoryMetricLabel(metric),
    positiveFillColor: colors.positiveMarkerColor,
    negativeFillColor: colors.negativeMarkerColor,
    neutralFillColor: colors.zeroLineColor,
  };
  return {
    data: points.map((point) => {
      const periodMetricDate = new Date(point.periodEndDate);
      return {
        ...point,
        periodMetricDate,
        month: month.format(periodMetricDate),
      };
    }),
    height: MONTHLY_CHART_HEIGHT,
    background: { visible: false },
    theme: { params: dashboardThemeParams(colors) },
    legend: { enabled: false },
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
      isAreaHistoryMetric(metric)
        ? createHistoryAreaSeries(args, context)
        : createHistoryBarSeries(args, context),
    ],
  };
}
