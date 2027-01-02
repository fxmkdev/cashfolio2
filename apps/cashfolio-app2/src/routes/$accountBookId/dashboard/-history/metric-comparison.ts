import {
  isAreaHistoryMetric,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import {
  isHistoryScopedMetric,
  type HistoryViewSelection,
  type HistoryScopeOption,
} from "@/shared/reporting/history-scope";
import type { PeriodHistoryPoint } from "@/server/period-history";
import { historyPointIssue } from "./point-navigation";
import type { ReportHistoryBatch } from "./monthly-history";

export const presets = [
  ["income", "expenses"],
  ["assets", "liabilities"],
  ["savings", "gainsLosses"],
] as const satisfies readonly (readonly HistoryMetric[])[];

// Retain the last known name when a report no longer offers this scope.
export type MetricSelection = HistoryViewSelection & {
  option?: HistoryScopeOption;
};
export type ComparedMetric = MetricSelection & { available: boolean };
export type MetricValue = {
  amount: number;
  issue: ReturnType<typeof historyPointIssue>;
};
export type TimelinePoint = PeriodHistoryPoint & {
  valuesBySeries?: (MetricValue | undefined)[];
};

export function sameSeries(a: HistoryViewSelection, b: HistoryViewSelection) {
  return a.metric === b.metric && a.scope === b.scope;
}

export function validComparison(draft: HistoryViewSelection[]) {
  return (
    draft.length >= 2 &&
    draft.length <= 3 &&
    draft.every(
      (item, index) =>
        isAreaHistoryMetric(item.metric) ===
          isAreaHistoryMetric(draft[0].metric) &&
        !draft.slice(0, index).some((other) => sameSeries(item, other)),
    )
  );
}

export function resolveMetric(
  selection: MetricSelection,
  options: ReportHistoryBatch["scopeOptions"],
  hasCashAccounts: boolean,
): ComparedMetric {
  const { metric, scope } = selection;
  const option =
    isHistoryScopedMetric(metric) && scope !== "total"
      ? options[metric].find((o) => o.value === scope)
      : undefined;
  return {
    metric,
    scope,
    option: option ?? selection.option,
    available:
      (scope === "total" || !!option) &&
      (metric !== "cashFlow" || hasCashAccounts),
  };
}

// The series index is the column key, since two scopes can use the same metric.
// Each input has already been checked against the same requested calendar.
export function combinePoints(
  series: ComparedMetric[],
  sources: (PeriodHistoryPoint[] | undefined)[],
): TimelinePoint[] | null {
  const anchor = sources.find((points) => points !== undefined);
  if (!anchor) return [];
  if (
    sources.some(
      (points) =>
        points &&
        (points.length !== anchor.length ||
          points.some(
            (p, i) =>
              p.periodValue !== anchor[i].periodValue ||
              p.periodEndDate !== anchor[i].periodEndDate ||
              p.periodStartDate !== anchor[i].periodStartDate,
          )),
    )
  )
    return null;
  return anchor.map((p, i) => ({
    ...p,
    valuesBySeries: series.map(({ metric }, index) => {
      const point = sources[index]?.[i];
      return (
        point && {
          amount: point[metric],
          issue: historyPointIssue(point, metric),
        }
      );
    }),
  }));
}
