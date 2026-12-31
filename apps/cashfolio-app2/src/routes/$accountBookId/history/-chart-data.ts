import type { AgZoomEvent, AgInitialStateZoomRange } from "ag-charts-community";
import { addUtcDays } from "@/shared/date";
import {
  getExplicitPeriodDateRange,
  parseExplicitPeriodSelection,
} from "@/shared/reporting/period";
import type { PeriodHistoryResponse } from "@/server/period-history";
import {
  isAreaHistoryMetric,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import type { HistoryPeriodMode } from "./-page-types";
import {
  getDefaultRangeButtonLabel,
  historyPresetStart,
  type HistoryPreset,
} from "./-range-controls";

export type HistoryChartDatum = {
  periodValue: string;
  periodLabel: string;
  periodStart: Date;
  periodEndExclusive: Date;
  periodMetricDate: Date;
  totalReturn: number;
  savings: number;
  cashFlow: number;
  income: number;
  expenses: number;
  gainsLosses: number;
  assets: number;
  liabilities: number;
  netWorth: number;
  cumulativeMetric: number;
  rollingAverageMetric: number | null;
};

export type HistoryOpeningBalancePoint =
  PeriodHistoryResponse["openingBalancePoint"];

export type HistoryVisibleRange = NonNullable<AgZoomEvent["rangeX"]>;

export type HistoryRangeSelection =
  | HistoryPreset
  | {
      start: number;
      end: number;
      flow?: {
        first: string;
        last: string;
        ratioX: AgZoomEvent["ratioX"];
      };
    };

export function getHistoryChartRange(args: {
  chartData: HistoryChartDatum[];
  selectedMetric: HistoryMetric;
  periodMode: HistoryPeriodMode;
  selection?: HistoryRangeSelection;
}) {
  const { chartData, selection = getDefaultRangeButtonLabel(args.periodMode) } =
    args;
  const first = chartData[0];
  const last = chartData.at(-1);
  if (!first || !last) return;
  const balance = isAreaHistoryMetric(args.selectedMetric);
  const min = (balance ? first.periodMetricDate : first.periodStart).getTime();
  const max = (balance ? last.periodMetricDate : last.periodStart).getTime();
  // A previous custom window may be entirely outside a refresh's recent
  // batch. Show the available domain until those dates have loaded.
  let start = min;
  let end = max;
  if (typeof selection === "string") {
    if (selection !== "All")
      start = historyPresetStart(selection, new Date(max)).getTime();
  } else if (balance) {
    // A bar is identified by its period start, which can precede the book's
    // opening date. Resolve its close before checking for overlap. The real
    // period follows the opening balance if they share the same start date.
    const close = selection.flow
      ? chartData
          .findLast((point) => point.periodStart.getTime() === selection.end)
          ?.periodMetricDate.getTime()
      : undefined;
    const selectedEnd = close ?? selection.end;
    if (selectedEnd >= min && selection.start <= max) {
      start = selection.start;
      end = selectedEnd;
      // A newly started period may have only one day of data.
      if (start === end) start = addUtcDays(new Date(end), -1).getTime();
    }
  } else if (
    selection.end >= min &&
    selection.start < last.periodEndExclusive.getTime()
  ) {
    // Always convert the original dates to avoid drift on repeated switches.
    const periodStartAt = (time: number) =>
      (
        chartData.find((point) => point.periodEndExclusive.getTime() > time) ??
        last
      ).periodStart.getTime();
    start = periodStartAt(selection.start);
    end = periodStartAt(selection.end);
  }
  return {
    start: { __type: "date" as const, value: Math.max(start, min) },
    end: { __type: "date" as const, value: Math.min(end, max) },
  };
}

export function toRangeBoundaryTimestamp(
  value: HistoryVisibleRange["start"] | AgInitialStateZoomRange["start"],
): number | null {
  if (value == null) {
    return null;
  }

  if (value instanceof Date) {
    return value.getTime();
  }

  if (typeof value === "object") {
    return toRangeBoundaryTimestamp(value.value);
  }

  if (typeof value === "bigint") {
    const timestamp = Number(value);
    return Number.isSafeInteger(timestamp) ? timestamp : null;
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }

  return null;
}

export function getHistoryMetricValue(
  datum: HistoryChartDatum,
  metric: HistoryMetric,
): number {
  return datum[metric] ?? 0;
}

export function rebaseHistoryChartDataCumulativeToVisibleRange(args: {
  chartData: HistoryChartDatum[];
  visibleRangeX: HistoryVisibleRange | null;
  selectedMetric: HistoryMetric;
}): HistoryChartDatum[] {
  if (args.chartData.length === 0) {
    return [];
  }

  const rangeStart = toRangeBoundaryTimestamp(args.visibleRangeX?.start);
  const rangeEnd = toRangeBoundaryTimestamp(args.visibleRangeX?.end);
  const firstVisibleIndex = args.chartData.findIndex((datum) => {
    const periodStartTimestamp = datum.periodStart.getTime();
    const periodEndExclusiveTimestamp = datum.periodEndExclusive.getTime();
    const isAfterStart =
      rangeStart == null || periodEndExclusiveTimestamp > rangeStart;
    const isBeforeEnd = rangeEnd == null || periodStartTimestamp <= rangeEnd;
    return isAfterStart && isBeforeEnd;
  });
  const rebaseStartIndex = firstVisibleIndex >= 0 ? firstVisibleIndex : 0;

  let cumulativeMetric = 0;
  return args.chartData.map((datum, index) => {
    if (index < rebaseStartIndex) {
      return {
        ...datum,
        cumulativeMetric: 0,
      };
    }

    cumulativeMetric += getHistoryMetricValue(datum, args.selectedMetric);
    return {
      ...datum,
      cumulativeMetric,
    };
  });
}

export function mapHistoryPointsToChartData(
  points: PeriodHistoryResponse["points"],
): HistoryChartDatum[] {
  return points.flatMap((point) => {
    const explicitPeriod = parseExplicitPeriodSelection(point.periodValue);
    if (!explicitPeriod) {
      return [];
    }

    const { from, toExclusive } = getExplicitPeriodDateRange(explicitPeriod);
    const parsedPeriodEndDate = new Date(point.periodEndDate);
    const periodMetricDate = Number.isNaN(parsedPeriodEndDate.getTime())
      ? addUtcDays(toExclusive, -1)
      : parsedPeriodEndDate;

    return [
      {
        periodValue: point.periodValue,
        periodLabel: point.periodLabel,
        periodStart: from,
        periodEndExclusive: toExclusive,
        periodMetricDate,
        totalReturn: point.totalReturn,
        savings: point.savings,
        cashFlow: point.cashFlow,
        income: point.income,
        expenses: point.expenses,
        gainsLosses: point.gainsLosses,
        assets: point.assets,
        liabilities: point.liabilities,
        netWorth: point.netWorth,
        cumulativeMetric: 0,
        rollingAverageMetric: null,
      },
    ];
  });
}

// On the first UTC day, the newest point is the previous completed unit.
export function currentHistoryPeriod(chartData: HistoryChartDatum[]) {
  const last = chartData.at(-1);
  return last && last.periodMetricDate < addUtcDays(last.periodEndExclusive, -1)
    ? last
    : undefined;
}

function getRollingAverageWindowSize(periodMode: HistoryPeriodMode): number {
  return periodMode === "year" ? 5 : 12;
}

export function addRollingAverageMetricToChartData(args: {
  chartData: HistoryChartDatum[];
  selectedMetric: HistoryMetric;
  periodMode: HistoryPeriodMode;
  isHistoryComplete?: boolean;
}): HistoryChartDatum[] {
  if (isAreaHistoryMetric(args.selectedMetric)) {
    return args.chartData;
  }

  const windowSize = getRollingAverageWindowSize(args.periodMode);
  const current = currentHistoryPeriod(args.chartData);

  return args.chartData.map((datum, index) => {
    // Until the oldest batch arrives, a short window means earlier values
    // are missing. Only the book's actual start justifies a shorter average.
    if (
      datum === current ||
      (args.isHistoryComplete === false && index + 1 < windowSize)
    ) {
      return {
        ...datum,
        rollingAverageMetric: null,
      };
    }

    const startIndex = Math.max(0, index - windowSize + 1);
    const trailingValues = args.chartData
      .slice(startIndex, index + 1)
      .map((point) => getHistoryMetricValue(point, args.selectedMetric));
    const rollingAverageMetric =
      trailingValues.reduce((sum, value) => sum + value, 0) /
      trailingValues.length;

    return {
      ...datum,
      rollingAverageMetric,
    };
  });
}

export function prependOpeningBalanceChartDatum(args: {
  chartData: HistoryChartDatum[];
  selectedMetric: HistoryMetric;
  openingBalancePoint?: HistoryOpeningBalancePoint | null;
}): HistoryChartDatum[] {
  if (!isAreaHistoryMetric(args.selectedMetric)) {
    return args.chartData;
  }

  if (!args.openingBalancePoint) {
    return args.chartData;
  }

  const openingDate = new Date(args.openingBalancePoint.date);
  if (Number.isNaN(openingDate.getTime())) {
    return args.chartData;
  }

  if (args.chartData.length > 0) {
    const firstPointMetricDate = args.chartData[0].periodMetricDate;
    if (openingDate.getTime() >= firstPointMetricDate.getTime()) {
      return args.chartData;
    }
  }

  const openingDatum: HistoryChartDatum = {
    periodValue: `opening-balance:${openingDate.toISOString().slice(0, 10)}`,
    periodLabel: args.openingBalancePoint.label,
    periodStart: openingDate,
    periodEndExclusive: addUtcDays(openingDate, 1),
    periodMetricDate: openingDate,
    totalReturn: 0,
    savings: 0,
    cashFlow: 0,
    income: 0,
    expenses: 0,
    gainsLosses: 0,
    assets: args.openingBalancePoint.assets,
    liabilities: args.openingBalancePoint.liabilities,
    netWorth: args.openingBalancePoint.netWorth,
    cumulativeMetric: 0,
    rollingAverageMetric: null,
  };

  return [openingDatum, ...args.chartData];
}
