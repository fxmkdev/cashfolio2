import { seriesHighlight } from "@/components/charts/series-highlight";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type {
  AgBarSeriesOptions,
  AgCartesianChartOptions,
  AgStandaloneChartOptions,
} from "ag-charts-community";
import { useMemo } from "react";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { useUserLocale } from "@/user-locale-context";

export type PeriodBreakdownChartDatum = {
  id: string;
  label: string;
  kind: "group" | "account" | "other";
  amount: number;
  current?: number | null;
  baseline?: number | null;
  baselineLabel?: string;
  changeLabel?: string;
  percentage: number;
  isDrillable: boolean;
  average?: number;
  markerValue?: number;
  categoryColor?: string;
  comparison?: { averageLabel: string; average: string; difference: string };
  amountLabel: string;
  percentageLabel: string;
};

export type PeriodBreakdownNodeDatum = PeriodBreakdownChartDatum;
export type PeriodBreakdownChartOptions =
  AgStandaloneChartOptions<PeriodBreakdownChartDatum> | AgCartesianChartOptions;

export function buildBreakdownTooltipData(
  args: {
    comparison?: PeriodBreakdownChartDatum["comparison"];
    label: string;
    amountLabel: string;
    percentageLabel: string;
  },
  shareLabel: string | undefined = undefined,
  t: TFunction<string>,
) {
  return {
    heading: args.label,
    data: [
      { label: t("reports:amount"), value: args.amountLabel },
      { label: shareLabel ?? t("reports:share"), value: args.percentageLabel },
      ...(args.comparison
        ? [
            {
              label: args.comparison.averageLabel,
              value: args.comparison.average,
            },
            {
              label: t("reports:differenceFromAverage"),
              value: args.comparison.difference,
            },
          ]
        : []),
    ],
  };
}

export function buildCommonChartThemeParams(colors: DashboardChartThemeColors) {
  return {
    textColor: colors.chartTextColor,
    foregroundColor: colors.chartTextColor,
    borderColor: colors.themeBorderColor,
    tooltipBackgroundColor: colors.tooltipBackgroundColor,
    tooltipBorder: true,
    tooltipTextColor: colors.tooltipTextColor,
    tooltipSubtleTextColor: colors.tooltipSubtleTextColor,
  };
}

type ChartArgs = {
  chartData: PeriodBreakdownChartDatum[];
  colorBySign?: boolean;
  comparisonLabel?: string;
  colors: DashboardChartThemeColors;
  onNodeDoubleClick: (
    datum: PeriodBreakdownNodeDatum,
    event: Event,
    previous?: boolean,
  ) => void;
};

type SeriesArgs = Pick<
  ChartArgs,
  "colors" | "onNodeDoubleClick" | "colorBySign"
> & {
  sortedData: PeriodBreakdownChartDatum[];
  t: TFunction<"reports">;
};

function monthlyMarker(
  colors: DashboardChartThemeColors,
  paired: boolean,
): AgBarSeriesOptions<PeriodBreakdownChartDatum>["errorBar"] {
  return {
    yLowerKey: paired ? "markerValue" : "average",
    yUpperKey: paired ? "markerValue" : "average",
    itemStyler: ({ datum }) =>
      datum.average == null ? { visible: false, cap: { visible: false } } : {},
    stroke: colors.chartTextColor,
    cap: {
      length: paired ? 14 : 20,
      strokeWidth: 3,
      stroke: colors.chartTextColor,
    },
  };
}

function pairedSeries(
  { sortedData, colors, onNodeDoubleClick, t }: SeriesArgs,
  comparisonLabel: string,
) {
  const marker = monthlyMarker(colors, true);
  // A missing error-bar key drops the entire bar in a grouped series.
  // Keep the numeric domain unchanged and hide only the missing marker.
  const pairedData = sortedData.map((datum) => ({
    ...datum,
    markerValue: datum.average ?? datum.amount,
  }));
  const paired = (
    previous: boolean,
  ): AgBarSeriesOptions<PeriodBreakdownChartDatum> => ({
    type: "bar",
    direction: "horizontal",
    grouped: true,
    data: pairedData,
    highlight: seriesHighlight.bar,
    xKey: "id",
    yKey: previous ? "baseline" : "current",
    yName: previous ? comparisonLabel : t("reports:currentPeriod"),
    itemStyler: ({ datum }) => ({
      fill: datum.categoryColor,
      stroke: datum.categoryColor,
    }),
    fillOpacity: previous ? 0.55 : 1,
    ...(!previous &&
      sortedData.some((d) => d.average != null) && { errorBar: marker }),
    tooltip: {
      renderer: ({ datum }) => {
        const result = buildBreakdownTooltipData(datum, undefined, t);
        result.data.splice(
          1,
          0,
          { label: comparisonLabel, value: datum.baselineLabel ?? "—" },
          {
            label: t("reports:categoryChange"),
            value: datum.changeLabel ?? "—",
          },
        );
        return result;
      },
    },
    listeners: {
      seriesNodeDoubleClick: ({ datum, event }) =>
        onNodeDoubleClick(datum, event, previous),
    },
  });

  return [paired(false), paired(true)];
}

function singleSeries({
  sortedData,
  colors,
  colorBySign,
  onNodeDoubleClick,
  t,
}: SeriesArgs) {
  const marker = monthlyMarker(colors, false);
  return sortedData.map<AgBarSeriesOptions<PeriodBreakdownChartDatum>>(
    (datum) => {
      const color =
        datum.amount > 0
          ? colors.positiveMarkerColor
          : datum.amount < 0
            ? colors.negativeMarkerColor
            : colors.zeroLineColor;
      return {
        type: "bar",
        highlight: seriesHighlight.bar,
        data: [datum],
        direction: "horizontal",
        grouped: false,
        ...(colorBySign && { fill: color, stroke: color }),
        widthRatio: 0.72,
        xKey: "id",
        yKey: "amount",
        yName: datum.label,
        // Coincident caps draw one vertical tick on the bar's own value axis.
        // Its domain and visibility then follow the series, including legend toggles.
        ...(datum.average != null && {
          errorBar: marker,
        }),
        showInLegend: !colorBySign,
        tooltip: {
          renderer: ({ datum }: { datum: PeriodBreakdownChartDatum }) =>
            buildBreakdownTooltipData(
              datum,
              colorBySign ? t("reports:absoluteShare") : t("reports:share"),
              t,
            ),
        },
        listeners: {
          seriesNodeDoubleClick: ({ datum, event }) =>
            onNodeDoubleClick(datum as PeriodBreakdownChartDatum, event),
        },
      };
    },
  );
}

export function usePeriodBreakdownChartOptions(
  args: ChartArgs,
): AgCartesianChartOptions {
  const { t } = useTranslation("reports");

  const {
    chartData,
    colorBySign = false,
    colors,
    onNodeDoubleClick,
    comparisonLabel,
  } = args;
  const userLocale = useUserLocale();
  const amountCompactFormatter = useMemo(
    () =>
      new Intl.NumberFormat(userLocale, {
        notation: "compact",
        maximumFractionDigits: 1,
      }),
    [userLocale],
  );

  return useMemo(() => {
    const sortedData = comparisonLabel
      ? chartData
      : [...chartData].sort((a, b) => b.amount - a.amount);
    const labelById = new Map(
      sortedData.map((datum) => [datum.id, datum.label]),
    );
    const seriesArgs = {
      sortedData,
      colors,
      colorBySign,
      onNodeDoubleClick,
      t,
    };
    return {
      height: Math.max(
        440,
        sortedData.length * (comparisonLabel ? 48 : 40) + 140,
      ),
      background: { visible: false },
      theme: { params: buildCommonChartThemeParams(colors) },
      legend: {
        enabled: !colorBySign && !comparisonLabel,
        position: "bottom",
      },
      tooltip: {
        mode:
          !comparisonLabel &&
          (sortedData.length === 2 || sortedData.length === 3)
            ? "shared"
            : "single",
      },
      series: comparisonLabel
        ? pairedSeries(seriesArgs, comparisonLabel)
        : singleSeries(seriesArgs),
      axes: {
        y: {
          type: "category",
          reverse: false,
          label: {
            formatter: ({ value }) =>
              labelById.get(String(value)) ?? String(value),
          },
        },
        x: {
          type: "number",
          label: {
            formatter: ({ value }) => amountCompactFormatter.format(value),
          },
          crossLines: [
            {
              type: "line",
              value: 0,
              stroke: colors.zeroLineColor,
              strokeWidth: 1,
              lineDash: [5, 5],
            },
          ],
        },
      },
    };
  }, [
    t,
    comparisonLabel,
    amountCompactFormatter,
    chartData,
    colorBySign,
    colors,
    onNodeDoubleClick,
  ]);
}
