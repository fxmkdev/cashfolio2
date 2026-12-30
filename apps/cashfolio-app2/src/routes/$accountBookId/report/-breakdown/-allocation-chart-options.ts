import { useDisplay } from "../-display";
import { seriesHighlight } from "@/components/charts/series-highlight";
import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import type { AgStandaloneChartOptions } from "ag-charts-community";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import {
  buildBreakdownTooltipData,
  buildCommonChartThemeParams,
  type PeriodBreakdownChartDatum,
} from "./-breakdown-chart-options";

export function useAllocationChartOptions(args: {
  chartData: PeriodBreakdownChartDatum[];
  colors: DashboardChartThemeColors;
  totalAmountLabel: string;
  onNodeDoubleClick: (datum: PeriodBreakdownChartDatum, event: Event) => void;
}): AgStandaloneChartOptions<PeriodBreakdownChartDatum> {
  const { t } = useTranslation("reports");

  const display = useDisplay();
  const { chartData, colors, totalAmountLabel, onNodeDoubleClick } = args;
  return useMemo(
    () => ({
      data: chartData,
      height: 440,
      background: { visible: false },
      theme: { params: buildCommonChartThemeParams(colors) },
      legend: { position: "bottom" },
      series: [
        {
          type: "donut",
          highlight: seriesHighlight.donut,
          itemPadding: 0,
          angleKey: "amount",
          calloutLabelKey: "label",
          sectorLabelKey: "percentageLabel",
          innerRadiusRatio: 0.7,
          outerRadiusRatio: 0.95,
          // The 1px sector gap used to inset both circular edges as well.
          innerRadiusOffset: 0.5,
          outerRadiusOffset: -0.5,
          calloutLabel: { minAngle: 10, wrapping: "never", truncate: false },
          sectorLabel: { wrapping: "never", truncate: false },
          innerLabels: [
            {
              text: totalAmountLabel,
              color: colors.chartTextColor,
              fontWeight: 600,
              fontSize: 18,
            },
          ],
          tooltip: {
            renderer: ({ datum }) =>
              buildBreakdownTooltipData(
                display
                  ? {
                      ...datum,
                      amountTitle: [t("reports:balance"), display.closing].join(
                        " · ",
                      ),
                    }
                  : datum,
                t,
              ),
          },
          listeners: {
            seriesNodeDoubleClick: ({ datum, event }) =>
              onNodeDoubleClick(datum, event),
          },
        },
      ],
    }),
    [t, display, chartData, colors, totalAmountLabel, onNodeDoubleClick],
  );
}
