import { type HistoryMetric } from "@/shared/reporting/history-metric";
import type { MantineTheme } from "@mantine/core";
import type {
  AgSeriesVisibilityChange,
  AgZoomEvent,
} from "ag-charts-community";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import type { HistoryPeriodMode } from "./-page-types";
import type { HistoryPreset } from "./-range-controls";
import type { HistoryChartDatum } from "./-chart-data";

export type HistoryChartOptionsArgs = {
  chartData: HistoryChartDatum[];
  periodMode: HistoryPeriodMode;
  selectedMetric: HistoryMetric;
  selectedMetricSeriesLabel?: string;
  showCumulativeSeries?: boolean;
  isHistoryComplete?: boolean;
  amountCompactFormatter: Intl.NumberFormat;
  currencyFormatter: Intl.NumberFormat;
  pointDateFormatter?: Intl.DateTimeFormat;
  colors: DashboardChartThemeColors;
  theme: MantineTheme;
  isDarkMode: boolean;
  onPeriodDoubleClick?: (periodValue: string) => void;
  rangeLabels?: Record<HistoryPreset, string>;
  onPreset?: (preset: HistoryPreset) => void;
  onZoom?: (event: AgZoomEvent) => void;
  onSeriesVisibilityChange?: (event: AgSeriesVisibilityChange) => void;
};
