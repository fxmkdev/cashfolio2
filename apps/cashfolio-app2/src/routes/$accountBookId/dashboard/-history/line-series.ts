import type { TFunction } from "i18next";
import type { AgLineSeriesOptions } from "ag-charts-community";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { historyLineStyle } from "@/components/charts/history-series";
import type { HistoryMetric } from "@/shared/reporting/history-metric";
import type { PeriodHistoryPoint } from "@/server/period-history";
import { historyLines, type LineSelection } from "./history-lines";
import { formatHistoryActual } from "./summary";
import type { HistoryRequestProps } from "./use-report-history";
import { monthlyHeading } from "./point-navigation";
import { monthlySeries } from "./annual-history";

export type HistoryLineModel = ReturnType<typeof historyLineModel>;

function lineHeading(
  overview: HistoryRequestProps["overview"],
  locale: string,
) {
  if (!overview.multiYear) return monthlyHeading(overview, locale);
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  return (point: PeriodHistoryPoint) =>
    point.periodStartDate
      ? date.formatRange(
          new Date(point.periodStartDate),
          new Date(point.periodEndDate),
        )
      : point.periodLabel;
}

export function historyLineModel(
  overview: HistoryRequestProps["overview"],
  metric: HistoryMetric,
  points: PeriodHistoryPoint[],
  prior: PeriodHistoryPoint[],
  selection: LineSelection,
  currency: Intl.NumberFormat,
  t: TFunction<string>,
) {
  const values = historyLines(overview, metric, points, prior, selection);
  const monthly = !overview.multiYear || monthlySeries(overview);
  const rolling = t("reports:historyRolling");
  const cumulative = t("reports:historyCumulative");
  const heading = selection.contributions
    ? monthlyHeading(overview, currency.resolvedOptions().locale)
    : lineHeading(overview, currency.resolvedOptions().locale);
  const rows = values.map((item, index) => {
    const field = (label: string, figure: typeof item.cumulative) =>
      figure && {
        label,
        value: formatHistoryActual(
          figure.value ?? 0,
          figure.issue,
          currency,
          t,
        ),
      };
    const count = item.rolling?.count;
    const duration =
      count &&
      (monthly
        ? t("calendar:monthCount", { count })
        : t("reports:historyYearCount", { count }));
    return {
      heading: heading(points[index]),
      rolling: field(
        duration ? `${rolling} (${duration})` : rolling,
        item.rolling,
      ),
      cumulative: field(cumulative, item.cumulative),
      rollingValue: item.rolling?.value ?? null,
      cumulativeValue: item.cumulative?.value ?? null,
    };
  });
  return {
    rows,
    selection: { rolling: selection.rolling, cumulative: selection.cumulative },
    rolling,
    cumulative,
    incomplete: values.some(
      (item) => item.rolling?.issue || item.cumulative?.issue,
    ),
    description: rows
      .map((row) =>
        [
          row.heading,
          ...[row.rolling, row.cumulative].flatMap((field) =>
            field ? [field.label + " " + field.value] : [],
          ),
        ].join(" · "),
      )
      .join(", "),
  };
}

export function lineSeries(
  model: HistoryLineModel,
  xKey: string,
  colors: DashboardChartThemeColors,
) {
  const series: AgLineSeriesOptions[] = [];
  for (const kind of ["rolling", "cumulative"] as const) {
    if (!model.selection[kind]) continue;
    const color =
      kind === "rolling" ? colors.netStrokeColor : colors.incomeStrokeColor;
    series.push({
      ...historyLineStyle(kind, color, color),
      xKey,
      yKey: kind + "Value",
      yName: model[kind],
      tooltip: {
        renderer: ({ datum }: { datum: HistoryLineModel["rows"][number] }) => {
          const field = datum[kind];
          return { heading: datum.heading, data: field ? [field] : [] };
        },
      },
    });
  }
  return series;
}
