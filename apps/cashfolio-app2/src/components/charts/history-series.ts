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
  const getAreaTooltipHeading = (datum: HistoryChartDatum) =>
    (args.pointDateFormatter ?? defaultPointDateFormatter).format(
      datum.periodMetricDate,
    );
  return {
    type: "area" as const,
    xKey: args.monthAxis ? "month" : "periodMetricDate",
    yKey: selectedMetricKey,
    yName: flowSeriesLabel,
    listeners: periodListeners,
    stroke:
      selectedMetricKey === "liabilities"
        ? negativeFillColor
        : positiveFillColor,
    fill:
      selectedMetricKey === "liabilities"
        ? negativeFillColor
        : positiveFillColor,
    fillOpacity: 0.4,
    segmentation:
      selectedMetricKey === "netWorth"
        ? {
            key: "y" as const,
            segments: [
              {
                stop: 0,
                fill: negativeFillColor,
                stroke: negativeFillColor,
              },
              {
                start: 0,
                fill: positiveFillColor,
                stroke: positiveFillColor,
              },
            ],
          }
        : undefined,
    marker: {
      enabled: args.monthAxis ?? false,
      size: 5,
      fill:
        selectedMetricKey === "liabilities"
          ? negativeFillColor
          : positiveFillColor,
      stroke:
        selectedMetricKey === "liabilities"
          ? negativeFillColor
          : positiveFillColor,
      itemStyler:
        selectedMetricKey === "netWorth"
          ? ({ datum }: { datum: unknown }) => {
              const color =
                (datum as HistoryChartDatum).netWorth < 0
                  ? negativeFillColor
                  : positiveFillColor;
              return { fill: color, stroke: color };
            }
          : undefined,
    },
    tooltip: {
      renderer: ({ datum }: { datum: unknown }) => {
        const point = datum as HistoryChartDatum;
        const color =
          selectedMetricKey === "liabilities" ||
          (selectedMetricKey === "netWorth" && point.netWorth < 0)
            ? negativeFillColor
            : positiveFillColor;
        return {
          heading: getAreaTooltipHeading(point),
          symbol: { line: { stroke: color } },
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
