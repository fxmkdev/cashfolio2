import { useTranslation } from "react-i18next";
import { type HistoryMetric } from "@/shared/reporting/history-metric";
import { useComputedColorScheme, useMantineTheme } from "@mantine/core";
import type {
  AgSeriesVisibilityChange,
  AgZoomEvent,
} from "ag-charts-community";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { HistoryDisplayData } from "./-history-loading";
import { getDashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import {
  createDisplayNumberFormatter,
  getCurrencyDecimals,
} from "@/shared/units/unit-format";
import { useUserLocale } from "@/user-locale-context";
import type { HistoryPeriodMode } from "./-page-types";
import {
  addRollingAverageMetricToChartData,
  createHistoryChartOptions,
  mapHistoryPointsToChartData,
  prependOpeningBalanceChartDatum,
  rebaseHistoryChartDataCumulativeToVisibleRange,
  type HistoryVisibleRange,
} from "./-chart-options";
import type { HistoryAccountDrillTarget } from "@/shared/reporting/history-account-drilldown";
import { useDefaultHistoryChartRange } from "./-use-default-chart-range";

export type HistoryChartModelArgs = {
  accountBookId: string;
  selectedMode: HistoryPeriodMode;
  selectedMetric: HistoryMetric;
  history: HistoryDisplayData;
  isHistoryComplete?: boolean;
  selectedMetricSeriesLabel?: string;
  drillTarget: HistoryAccountDrillTarget | null;
  onAccountPeriodDoubleClick: (
    target: HistoryAccountDrillTarget,
    periodValue: string,
  ) => void;
};

export function useHistoryChartModel({
  accountBookId,
  selectedMode,
  selectedMetric,
  history,
  isHistoryComplete = true,
  selectedMetricSeriesLabel,
  drillTarget,
  onAccountPeriodDoubleClick,
}: HistoryChartModelArgs) {
  const userLocale = useUserLocale();
  const activeReferenceCurrency = history.referenceCurrency;
  const theme = useMantineTheme();
  const isDarkMode = useComputedColorScheme() === "dark";
  const colors = useMemo(
    () => getDashboardChartThemeColors({ theme, isDarkMode }),
    [theme, isDarkMode],
  );

  const currencyFormatter = useMemo(
    () =>
      createDisplayNumberFormatter({
        locale: userLocale,
        style: "currency",
        currency: activeReferenceCurrency,
        decimals: getCurrencyDecimals(activeReferenceCurrency),
      }),
    [activeReferenceCurrency, userLocale],
  );

  const amountCompactFormatter = useMemo(
    () =>
      new Intl.NumberFormat(userLocale, {
        notation: "compact",
        maximumFractionDigits: 1,
      }),
    [userLocale],
  );
  const pointDateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(userLocale, {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        timeZone: "UTC",
      }),
    [userLocale],
  );

  const baseChartData = useMemo(
    () =>
      addRollingAverageMetricToChartData({
        chartData: mapHistoryPointsToChartData(history.points),
        selectedMetric,
        periodMode: selectedMode,
        isHistoryComplete,
      }),
    [selectedMetric, selectedMode, history.points, isHistoryComplete],
  );
  const chartData = useMemo(
    () =>
      prependOpeningBalanceChartDatum({
        chartData: baseChartData,
        selectedMetric,
        openingBalancePoint: history.openingBalancePoint,
      }),
    [baseChartData, selectedMetric, history.openingBalancePoint],
  );
  const [visibleRangeX, setVisibleRangeX] =
    useState<HistoryVisibleRange | null>(null);
  const [isCumulativeSeriesVisible, setIsCumulativeSeriesVisible] =
    useState(false);
  const rebasedChartData = useMemo(
    () =>
      rebaseHistoryChartDataCumulativeToVisibleRange({
        chartData,
        visibleRangeX,
        selectedMetric,
      }),
    [chartData, selectedMetric, visibleRangeX],
  );
  const { chartRef, rememberRange, rememberPreset } =
    useDefaultHistoryChartRange({
      accountBookId,
      selectedMode,
      selectedMetric,
      chartData,
      isHistoryComplete,
    });
  const handleChartZoom = useCallback(
    (event: AgZoomEvent) => {
      rememberRange(event);
      const nextRange = event.rangeX
        ? { start: event.rangeX.start, end: event.rangeX.end }
        : null;

      setVisibleRangeX((previousRange) => {
        const previousStart = previousRange?.start?.valueOf();
        const previousEnd = previousRange?.end?.valueOf();
        const nextStart = nextRange?.start?.valueOf();
        const nextEnd = nextRange?.end?.valueOf();
        if (previousStart === nextStart && previousEnd === nextEnd) {
          return previousRange;
        }

        return nextRange;
      });
    },
    [rememberRange],
  );

  const handleSeriesVisibilityChange = useCallback(
    (event: AgSeriesVisibilityChange) => {
      if (event.itemId !== "cumulativeMetric") {
        return;
      }

      setIsCumulativeSeriesVisible(event.visible);
    },
    [],
  );

  const handlePeriodDoubleClick = useCallback(
    (periodValue: string) => {
      if (drillTarget) onAccountPeriodDoubleClick(drillTarget, periodValue);
    },
    [drillTarget, onAccountPeriodDoubleClick],
  );

  const { t } = useTranslation("chart");
  const chartOptions = useMemo(
    () =>
      createHistoryChartOptions(
        {
          chartData: rebasedChartData,
          periodMode: selectedMode,
          selectedMetric,
          selectedMetricSeriesLabel,
          showCumulativeSeries: isCumulativeSeriesVisible,
          amountCompactFormatter,
          currencyFormatter,
          pointDateFormatter,
          colors,
          theme,
          isDarkMode,
          onPeriodDoubleClick: drillTarget
            ? handlePeriodDoubleClick
            : undefined,
          onZoom: handleChartZoom,
          onPreset: rememberPreset,
          rangeLabels: {
            "6M": t("sixMonths"),
            "1Y": t("oneYear"),
            "3Y": t("threeYears"),
            "5Y": t("fiveYears"),
            "10Y": t("tenYears"),
            All: t("all"),
          },
          onSeriesVisibilityChange: handleSeriesVisibilityChange,
          isHistoryComplete,
        },
        t,
      ),
    [
      amountCompactFormatter,
      rebasedChartData,
      colors,
      currencyFormatter,
      handleChartZoom,
      rememberPreset,
      t,
      drillTarget,
      handlePeriodDoubleClick,
      handleSeriesVisibilityChange,
      isCumulativeSeriesVisible,
      pointDateFormatter,
      selectedMode,
      selectedMetric,
      selectedMetricSeriesLabel,
      isDarkMode,
      isHistoryComplete,
      theme,
    ],
  );

  useEffect(() => {
    setVisibleRangeX(null);
  }, [accountBookId, selectedMode]);

  return { chartRef, chartOptions, chartData: rebasedChartData };
}
