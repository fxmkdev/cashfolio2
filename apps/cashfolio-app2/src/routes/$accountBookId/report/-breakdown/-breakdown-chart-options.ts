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
  baseline?: number | null;
  baselineLabel?: string;
  changeLabel?: string;
  percentage: number;
  isDrillable: boolean;
  amountLabel: string;
  percentageLabel: string;
};

export type PeriodBreakdownNodeDatum = PeriodBreakdownChartDatum;
export type PeriodBreakdownChartOptions =
  AgStandaloneChartOptions<PeriodBreakdownChartDatum> | AgCartesianChartOptions;

export function buildBreakdownTooltipData(
  args: PeriodBreakdownChartDatum,
  shareLabel: string | undefined = undefined,
  t: TFunction<string>,
  comparisonLabel?: string,
) {
  return {
    heading: args.label,
    data: [
      { label: t("reports:amount"), value: args.amountLabel },
      ...(comparisonLabel
        ? [
            { label: comparisonLabel, value: args.baselineLabel ?? "—" },
            {
              label: t("reports:categoryChange"),
              value: args.changeLabel ?? "—",
            },
          ]
        : []),
      { label: shareLabel ?? t("reports:share"), value: args.percentageLabel },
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
  onNodeDoubleClick: (datum: PeriodBreakdownNodeDatum, event: Event) => void;
};

// AG Charts also reports a hit on the comparison tick as a bar double-click.
function hitsCurrentBar(amount: number, x: unknown) {
  return (
    typeof x === "number" &&
    amount !== 0 &&
    x >= Math.min(0, amount) &&
    x <= Math.max(0, amount)
  );
}

function barSeries({
  sortedData,
  colors,
  colorBySign,
  onNodeDoubleClick,
  comparisonLabel,
  t,
}: Omit<ChartArgs, "chartData"> & {
  sortedData: PeriodBreakdownChartDatum[];
  t: TFunction<"reports">;
}) {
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
        // Coincident caps mark the comparison on the bar's own value axis.
        ...(comparisonLabel &&
          datum.baseline != null && {
            errorBar: {
              yLowerKey: "baseline",
              yUpperKey: "baseline",
              stroke: colors.chartTextColor,
              cap: {
                length: 20,
                strokeWidth: 3,
                stroke: colors.chartTextColor,
              },
            },
          }),
        tooltip: {
          renderer: ({ datum }: { datum: PeriodBreakdownChartDatum }) =>
            buildBreakdownTooltipData(
              datum,
              colorBySign ? t("reports:absoluteShare") : t("reports:share"),
              t,
              comparisonLabel,
            ),
        },
        listeners: {
          seriesNodeDoubleClick: ({ datum, event, coordinates }) => {
            if (
              datum.kind === "account" &&
              datum.baseline != null &&
              !hitsCurrentBar(datum.amount, coordinates?.x?.value)
            )
              return;
            onNodeDoubleClick(datum, event);
          },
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
    const sortedData = [...chartData].sort((a, b) => b.amount - a.amount);
    const labelById = new Map(
      sortedData.map((datum) => [datum.id, datum.label]),
    );
    return {
      height: Math.max(440, sortedData.length * 40 + 140),
      background: { visible: false },
      theme: { params: buildCommonChartThemeParams(colors) },
      legend: { enabled: false },
      tooltip: {
        mode:
          !comparisonLabel &&
          (sortedData.length === 2 || sortedData.length === 3)
            ? "shared"
            : "single",
      },
      series: barSeries({
        sortedData,
        colors,
        colorBySign,
        onNodeDoubleClick,
        comparisonLabel,
        t,
      }),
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
