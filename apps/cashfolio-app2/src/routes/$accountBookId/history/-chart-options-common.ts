import { getHistoryRangeControlStyles } from "@/components/charts/history-range-styles";
import type { TFunction } from "i18next";
import { dashboardThemeParams } from "@/components/charts/dashboard-chart-theme";
import {
  isAreaHistoryMetric,
  getHistoryMetricLabel,
} from "@/shared/reporting/history-metric";
import type { AgCartesianChartOptions } from "ag-charts-community";
import type { HistoryChartOptionsArgs } from "./-chart-options-types";
import { currentHistoryPeriod, type HistoryChartDatum } from "./-chart-data";
import { getAxisDomainForMetric } from "./-chart-options-axis-domain";
import { getHistoryRangeButtons } from "./-range-controls";
import { parseExplicitPeriodSelection } from "@/shared/reporting/period";

export function createHistorySeriesContext(
  args: HistoryChartOptionsArgs,
  t: TFunction<string>,
) {
  const positiveFillColor = args.isDarkMode
    ? args.theme.colors.green[5]
    : args.theme.colors.green[6];
  const negativeFillColor = args.isDarkMode
    ? args.theme.colors.red[5]
    : args.theme.colors.red[6];
  const neutralFillColor = args.isDarkMode
    ? args.theme.colors.gray[5]
    : args.theme.colors.gray[6];
  const currentPeriodBandFill = args.isDarkMode
    ? args.theme.colors.gray[7]
    : args.theme.colors.gray[2];
  const currentPeriodBandFillOpacity = args.isDarkMode ? 0.2 : 0.45;
  const rollingAverageStrokeColor = args.isDarkMode
    ? (args.theme.colors.cyan?.[4] ?? args.theme.colors.blue[3])
    : (args.theme.colors.cyan?.[7] ?? args.theme.colors.blue[8]);
  const rollingAverageMarkerFillColor = args.isDarkMode
    ? (args.theme.colors.cyan?.[3] ?? args.theme.colors.blue[2])
    : (args.theme.colors.cyan?.[6] ?? args.theme.colors.blue[7]);
  const selectedMetricLabel = getHistoryMetricLabel(args.selectedMetric, t);
  const flowSeriesLabel = args.selectedMetricSeriesLabel ?? selectedMetricLabel;
  const selectedMetricKey = args.selectedMetric;
  const cumulativeMetricLabel = t("reports:cumulativeSeries", {
    metric: flowSeriesLabel,
  });
  const rollingAverageMetricLabel = t("reports:rollingAverage", {
    window:
      args.periodMode === "year"
        ? t("chart:fiveYears")
        : t("reports:twelveMonths"),
    metric: flowSeriesLabel,
  });
  const periodListeners = args.onPeriodDoubleClick
    ? {
        seriesNodeDoubleClick: ({ datum }: { datum: unknown }) => {
          const point = datum as HistoryChartDatum;
          if (parseExplicitPeriodSelection(point.periodValue))
            args.onPeriodDoubleClick?.(point.periodValue);
        },
      }
    : undefined;

  return {
    positiveFillColor,
    negativeFillColor,
    neutralFillColor,
    currentPeriodBandFill,
    currentPeriodBandFillOpacity,
    rollingAverageStrokeColor,
    rollingAverageMarkerFillColor,
    selectedMetricKey,
    flowSeriesLabel,
    cumulativeMetricLabel,
    rollingAverageMetricLabel,
    periodListeners,
  };
}
export type HistorySeriesContext = ReturnType<
  typeof createHistorySeriesContext
>;

export function createHistoryCommonOptions(
  args: HistoryChartOptionsArgs,
  context: HistorySeriesContext,
): AgCartesianChartOptions {
  const {
    selectedMetricKey,
    currentPeriodBandFill,
    currentPeriodBandFillOpacity,
  } = context;
  const currentPeriod = currentHistoryPeriod(args.chartData);
  const lastMetricDate = args.chartData.at(-1)?.periodMetricDate;
  const rangeButtons = getHistoryRangeButtons(
    args.periodMode,
    args.onPreset,
    args.rangeLabels,
  );
  const rangeControlStyles = getHistoryRangeControlStyles(args);
  const axisDomain = getAxisDomainForMetric({
    chartData: args.chartData,
    selectedMetric: selectedMetricKey,
  });
  const isArea = isAreaHistoryMetric(selectedMetricKey);
  const unitTimeAxisUnit =
    args.periodMode === "year"
      ? { unit: "year" as const, utc: true }
      : { unit: "month" as const, utc: true };

  return {
    data: args.chartData,
    zoom: {
      // Preserve dates while prepending data. After backfill, the zoom
      // module can clear the active preset when cumulative data rebases.
      enabled: args.isHistoryComplete === false,
      autoScaling: { enabled: false },
      enableAxisDragging: false,
      enableAxisScrolling: false,
      enableDoubleClickToReset: false,
      enablePanning: false,
      enableScrolling: false,
      enableSelecting: false,
      enableTwoFingerZoom: false,
      onDataChange: { strategy: "preserveDomain" },
    },
    background: {
      visible: false,
    },
    theme: {
      params: dashboardThemeParams(args.colors),
    },
    legend: {
      enabled: !isArea,
    },
    tooltip: { mode: isArea ? "single" : "shared" },
    navigator: {
      enabled: args.isHistoryComplete !== false,
      miniChart: {
        enabled: false,
      },
    },
    ranges: {
      enabled: true,
      buttons:
        args.isHistoryComplete === false
          ? rangeButtons.map((button) => ({ ...button, enabled: false }))
          : rangeButtons,
      ...rangeControlStyles,
    },
    listeners:
      args.onZoom || args.onSeriesVisibilityChange
        ? {
            zoom: args.onZoom,
            seriesVisibilityChange: args.onSeriesVisibilityChange,
          }
        : undefined,
    axes: {
      x: {
        type: isArea ? ("time" as const) : ("unit-time" as const),
        unit: isArea ? undefined : unitTimeAxisUnit,
        nice: isArea ? false : undefined,
        max: isArea ? lastMetricDate : undefined,
        crossLines: currentPeriod
          ? [
              {
                type: "range",
                range: [
                  currentPeriod.periodStart,
                  isArea
                    ? currentPeriod.periodMetricDate
                    : currentPeriod.periodEndExclusive,
                ],
                fill: currentPeriodBandFill,
                fillOpacity: currentPeriodBandFillOpacity,
                strokeWidth: 0,
              },
            ]
          : undefined,
        label: {
          rotation: -25,
          format: args.periodMode === "year" ? "%Y" : "%b %Y",
        },
      },
      y: {
        type: "number",
        min: axisDomain.min,
        max: axisDomain.max,
        label: {
          formatter: ({ value }) => args.amountCompactFormatter.format(value),
        },
        crossLines: [
          {
            type: "line",
            value: 0,
            stroke: args.colors.zeroLineColor,
            strokeWidth: 1,
            lineDash: [5, 5],
          },
        ],
      },
    },
  };
}
