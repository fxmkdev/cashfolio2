import { seriesHighlight } from "./series-highlight";
import type {
  AgAreaSeriesOptions,
  AgBarSeriesOptions,
} from "ag-charts-community";
import type { HistoryMetric } from "@/shared/reporting/history-metric";
import { DEFAULT_USER_LOCALE } from "@/user-locale";

type HistoryChartDatum = Record<HistoryMetric, number> & {
  periodLabel: string;
  periodMetricDate: Date;
};
type HistorySeriesOptions = {
  currencyFormatter: Intl.NumberFormat;
  pointDateFormatter?: Intl.DateTimeFormat;
  monthAxis?: boolean;
};
type HistorySeriesContext = {
  positiveFillColor: string;
  negativeFillColor: string;
  neutralFillColor: string;
  selectedMetricKey: HistoryMetric;
  flowSeriesLabel: string;
  periodListeners?: {
    seriesNodeDoubleClick: (event: { datum: unknown }) => void;
  };
};

export function createHistoryBarSeries(
  args: HistorySeriesOptions,
  context: HistorySeriesContext,
): AgBarSeriesOptions {
  const {
    positiveFillColor,
    negativeFillColor,
    neutralFillColor,
    selectedMetricKey,
    flowSeriesLabel,
    periodListeners,
  } = context;
  return {
    type: "bar" as const,
    highlight: seriesHighlight.bar,
    xKey: args.monthAxis ? "month" : "periodStart",
    yKey: selectedMetricKey,
    yName: flowSeriesLabel,
    widthRatio: 0.72,
    listeners: periodListeners,
    itemStyler: ({ datum }: { datum: unknown }) => {
      if (selectedMetricKey === "expenses") {
        return {
          fill: negativeFillColor,
          stroke: negativeFillColor,
        };
      }

      const metricValue = (datum as HistoryChartDatum)[selectedMetricKey] ?? 0;
      const fill =
        metricValue > 0
          ? positiveFillColor
          : metricValue < 0
            ? negativeFillColor
            : neutralFillColor;

      return {
        fill,
        stroke: fill,
      };
    },
    tooltip: {
      renderer: ({ datum }: { datum: unknown }) => {
        const point = datum as HistoryChartDatum;
        return {
          heading: point.periodLabel,
          data: [
            {
              label: flowSeriesLabel,
              value: args.currencyFormatter.format(point[selectedMetricKey]),
            },
          ],
        };
      },
    },
  };
}

const defaultPointDateFormatter = new Intl.DateTimeFormat(DEFAULT_USER_LOCALE, {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "UTC",
});

function balanceStyle(color: string) {
  return { fill: color, stroke: color };
}

export function createHistoryAreaSeries(
  args: HistorySeriesOptions,
  context: HistorySeriesContext,
): AgAreaSeriesOptions {
  const {
    positiveFillColor,
    negativeFillColor,
    selectedMetricKey,
    flowSeriesLabel,
    periodListeners,
  } = context;
  const netWorth = selectedMetricKey === "netWorth";
  const baseColor =
    selectedMetricKey === "liabilities" ? negativeFillColor : positiveFillColor;
  const pointColor = (datum: HistoryChartDatum) =>
    netWorth && datum.netWorth < 0 ? negativeFillColor : baseColor;
  const dateFormatter = args.pointDateFormatter ?? defaultPointDateFormatter;
  return {
    type: "area",
    highlight: seriesHighlight.marker,
    xKey: args.monthAxis ? "month" : "periodMetricDate",
    yKey: selectedMetricKey,
    yName: flowSeriesLabel,
    listeners: periodListeners,
    ...balanceStyle(baseColor),
    fillOpacity: 0.4,
    segmentation: netWorth
      ? {
          key: "y",
          segments: [
            { stop: 0, ...balanceStyle(negativeFillColor) },
            { start: 0, ...balanceStyle(positiveFillColor) },
          ],
        }
      : undefined,
    marker: {
      enabled: args.monthAxis ?? false,
      size: 5,
      ...balanceStyle(baseColor),
      itemStyler: netWorth
        ? ({ datum }) => balanceStyle(pointColor(datum))
        : undefined,
    },
    tooltip: {
      renderer: ({ datum }) => {
        const point = datum as HistoryChartDatum;
        return {
          heading: dateFormatter.format(point.periodMetricDate),
          symbol: { line: { stroke: pointColor(point) } },
          data: [
            {
              label: flowSeriesLabel,
              value: args.currencyFormatter.format(point[selectedMetricKey]),
            },
          ],
        };
      },
    },
  };
}
