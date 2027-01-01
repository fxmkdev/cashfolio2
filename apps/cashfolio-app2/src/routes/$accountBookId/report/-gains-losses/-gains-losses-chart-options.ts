import { useDisplay } from "../-display";
import { seriesHighlight } from "@/components/charts/series-highlight";
import { useTranslation } from "react-i18next";
import type {
  AgBarSeriesOptions,
  AgCartesianChartOptions,
  AgWaterfallSeriesOptions,
  AgWaterfallSeriesTooltipRendererParams,
} from "ag-charts-community";
import { useMemo } from "react";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { useUserLocale } from "@/user-locale-context";
import { buildCommonChartThemeParams } from "../-breakdown/-breakdown-chart-options";
import type {
  GainsLossesWaterfallDatum,
  GainsLossesWaterfallTotal,
} from "./-gains-losses-waterfall-model";

function toFiniteNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : fallback;
  }

  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  return fallback;
}

export function useGainsLossesWaterfallChartOptions(args: {
  chartData: GainsLossesWaterfallDatum[];
  totalScope?: string;
  totals: GainsLossesWaterfallTotal[];
  totalGainLoss: number;
  totalAxisLabel: string;
  colors: DashboardChartThemeColors;
  waterfallPalette: {
    positive: string;
    negative: string;
    total: string;
  };
  currencyFormatter: Intl.NumberFormat;
  onNodeDoubleClick: (datum: GainsLossesWaterfallDatum, event: Event) => void;
}): AgCartesianChartOptions {
  const { t } = useTranslation("reports");

  const {
    chartData,
    totals,
    totalGainLoss,
    totalAxisLabel,
    colors,
    waterfallPalette,
    currencyFormatter,
    onNodeDoubleClick,
  } = args;
  const display = useDisplay();
  const { totalScope } = args;
  const safeTotalGainLoss = toFiniteNumber(totalGainLoss);
  // Compare at report precision so floating-point noise adds no rounding note.
  const hasRoundingDifference = useMemo(() => {
    const displayedTotal = chartData.reduce(
      (sum, datum) => sum + toFiniteNumber(datum.totalGainLoss),
      0,
    );
    return Number((safeTotalGainLoss - displayedTotal).toFixed(2)) !== 0;
  }, [chartData, safeTotalGainLoss]);
  const labelById = useMemo(
    () =>
      new Map(
        chartData.map((datum) => {
          const figure = display?.flow("gainsLosses", datum.id);
          return [
            datum.id,
            display && figure?.issue
              ? [datum.label, display.format(figure, "chart")].join(" · ")
              : datum.label,
          ];
        }),
      ),
    [chartData, display],
  );
  const userLocale = useUserLocale();
  const amountCompactFormatter = useMemo(
    () =>
      new Intl.NumberFormat(userLocale, {
        notation: "compact",
        maximumFractionDigits: 1,
      }),
    [userLocale],
  );

  const waterfallSeries = useMemo<
    AgWaterfallSeriesOptions<GainsLossesWaterfallDatum>
  >(
    () => ({
      type: "waterfall",
      highlight: seriesHighlight.waterfall,
      xKey: "id",
      yKey: "totalGainLoss",
      yName: t("reports:gainLoss"),
      widthRatio: 0.72,
      totals,
      item: {
        positive: {
          fill: waterfallPalette.positive,
          stroke: waterfallPalette.positive,
        },
        negative: {
          fill: waterfallPalette.negative,
          stroke: waterfallPalette.negative,
        },
        total: {
          fill: waterfallPalette.total,
          stroke: waterfallPalette.total,
        },
      },
      tooltip: {
        renderer: (
          params: AgWaterfallSeriesTooltipRendererParams<GainsLossesWaterfallDatum>,
        ) => {
          const { datum, itemType } = params;
          const node = datum as Partial<GainsLossesWaterfallDatum> | undefined;
          const isAggregateItem =
            itemType === "total" || itemType === "subtotal";
          const amount = isAggregateItem
            ? safeTotalGainLoss
            : toFiniteNumber(node?.totalGainLoss);

          return {
            heading: isAggregateItem
              ? totalAxisLabel
              : String(node?.label ?? totalAxisLabel),
            ...(isAggregateItem && hasRoundingDifference
              ? {
                  title: t("reports:groupRounding"),
                }
              : {}),
            data: [
              {
                label: display?.caption ?? t("reports:total"),
                value: display
                  ? display.tooltip(
                      display.flow(
                        "gainsLosses",
                        isAggregateItem ? totalScope : node?.id,
                      ),
                    )
                  : currencyFormatter.format(amount),
              },
            ],
          };
        },
      },
      listeners: {
        seriesNodeDoubleClick: ({ datum, event }) => {
          if (datum == null) {
            return;
          }

          const node = datum as Partial<GainsLossesWaterfallDatum>;
          if (
            typeof node.id !== "string" ||
            typeof node.label !== "string" ||
            typeof node.isDrillable !== "boolean"
          ) {
            return;
          }

          onNodeDoubleClick(
            {
              id: node.id,
              label: node.label,
              totalGainLoss: toFiniteNumber(node.totalGainLoss),
              isDrillable: node.isDrillable,
            },
            event,
          );
        },
      },
    }),
    [
      t,
      currencyFormatter,
      hasRoundingDifference,
      display,
      totalScope,
      onNodeDoubleClick,
      totalAxisLabel,
      safeTotalGainLoss,
      totals,
      waterfallPalette.negative,
      waterfallPalette.positive,
      waterfallPalette.total,
    ],
  );

  const singleBarSeries = useMemo<
    AgBarSeriesOptions<GainsLossesWaterfallDatum>
  >(
    () => ({
      type: "bar",
      highlight: seriesHighlight.bar,
      xKey: "id",
      yKey: "totalGainLoss",
      yName: t("reports:gainLoss"),
      widthRatio: 0.72,
      itemStyler: ({ datum }) => {
        const amount = toFiniteNumber(
          (datum as Partial<GainsLossesWaterfallDatum>).totalGainLoss,
        );
        const fill =
          amount >= 0 ? waterfallPalette.positive : waterfallPalette.negative;
        return {
          fill,
          stroke: fill,
        };
      },
      tooltip: {
        renderer: ({ datum }) => {
          const node = datum as Partial<GainsLossesWaterfallDatum>;
          return {
            heading: String(node.label ?? totalAxisLabel),
            data: [
              {
                label: display?.caption ?? t("reports:total"),
                value: display
                  ? display.tooltip(display.flow("gainsLosses", node.id))
                  : currencyFormatter.format(
                      toFiniteNumber(node.totalGainLoss),
                    ),
              },
            ],
          };
        },
      },
      listeners: {
        seriesNodeDoubleClick: ({ datum, event }) => {
          const node = datum as Partial<GainsLossesWaterfallDatum>;
          if (
            typeof node.id !== "string" ||
            typeof node.label !== "string" ||
            typeof node.isDrillable !== "boolean"
          ) {
            return;
          }

          onNodeDoubleClick(
            {
              id: node.id,
              label: node.label,
              totalGainLoss: toFiniteNumber(node.totalGainLoss),
              isDrillable: node.isDrillable,
            },
            event,
          );
        },
      },
    }),
    [
      t,
      currencyFormatter,
      display,
      onNodeDoubleClick,
      totalAxisLabel,
      waterfallPalette.negative,
      waterfallPalette.positive,
    ],
  );

  const chartSeries = useMemo(
    () => (chartData.length === 1 ? [singleBarSeries] : [waterfallSeries]),
    [chartData.length, singleBarSeries, waterfallSeries],
  );

  return useMemo(
    () => ({
      data: display
        ? chartData.map((row) => ({
            ...row,
            totalGainLoss:
              display.flow("gainsLosses", row.id).value === null
                ? null
                : row.totalGainLoss / display.divisor,
          }))
        : chartData,
      height: 440,
      background: {
        visible: false,
      },
      theme: {
        params: buildCommonChartThemeParams(colors),
      },
      legend: {
        enabled: false,
      },
      overlays: {
        // Drilldown card shell already handles empty states. Keeping chart
        // overlays disabled prevents false "No data to display" messages when
        // AG Charts misclassifies transitional waterfall states.
        noData: { enabled: false },
        noVisibleSeries: { enabled: false },
      },
      series: chartSeries,
      axes: {
        x: {
          type: "category",
          label: {
            formatter: ({ value }) =>
              labelById.get(String(value)) ?? String(value),
            rotation: -25,
          },
        },
        y: {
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
    }),
    [
      amountCompactFormatter,
      chartData,
      chartSeries,
      colors,
      labelById,
      display,
    ],
  );
}
