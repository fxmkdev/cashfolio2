import { seriesHighlight } from "@/components/charts/series-highlight";
import { createHistoryBarSeries } from "@/components/charts/history-series";
import type { AgCartesianChartOptions } from "ag-charts-community";
import type { HistoryChartOptionsArgs } from "./-chart-options-types";
import type { HistorySeriesContext } from "./-chart-options-common";
import type { HistoryChartDatum } from "./-chart-data";

export function createHistoryFlowSeries(
  args: HistoryChartOptionsArgs,
  context: HistorySeriesContext,
): NonNullable<AgCartesianChartOptions["series"]> {
  const {
    rollingAverageStrokeColor,
    rollingAverageMarkerFillColor,
    cumulativeMetricLabel,
    rollingAverageMetricLabel,
  } = context;
  return [
    createHistoryBarSeries(args, context),
    {
      type: "line" as const,
      xKey: "periodStart",
      yKey: "rollingAverageMetric",
      highlight: seriesHighlight.marker,
      yName: rollingAverageMetricLabel,
      stroke: rollingAverageStrokeColor,
      strokeWidth: 2,
      lineDash: [6, 4],
      marker: {
        size: 5,
        fill: rollingAverageMarkerFillColor,
        stroke: rollingAverageStrokeColor,
      },
      tooltip: {
        renderer: ({ datum }: { datum: unknown }) => {
          const point = datum as HistoryChartDatum;
          const rollingAverageValue = point.rollingAverageMetric;
          return {
            heading: point.periodLabel,
            data: [
              {
                label: rollingAverageMetricLabel,
                value:
                  rollingAverageValue == null
                    ? "-"
                    : args.currencyFormatter.format(rollingAverageValue),
              },
            ],
          };
        },
      },
    },
    {
      type: "line" as const,
      xKey: "periodStart",
      yKey: "cumulativeMetric",
      highlight: seriesHighlight.marker,
      yName: cumulativeMetricLabel,
      visible: args.showCumulativeSeries ?? false,
      stroke: args.isDarkMode
        ? args.theme.colors.blue[2]
        : args.theme.colors.blue[7],
      strokeWidth: 3,
      marker: {
        size: 6,
        fill: args.isDarkMode
          ? args.theme.colors.blue[1]
          : args.theme.colors.blue[6],
        stroke: args.isDarkMode
          ? args.theme.colors.blue[2]
          : args.theme.colors.blue[7],
      },
      tooltip: {
        renderer: ({ datum }: { datum: unknown }) => {
          const point = datum as HistoryChartDatum;
          return {
            heading: point.periodLabel,
            data: [
              {
                label: cumulativeMetricLabel,
                value: args.currencyFormatter.format(point.cumulativeMetric),
              },
            ],
          };
        },
      },
    },
  ];
}
