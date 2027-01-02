import { rollingHistoryRange } from "./history-lines";
import type { ChosenComparison } from "@/shared/reporting/comparison-calendar";
import { loadAnnualHistory } from "./annual-history";
import { resourceFailure } from "@/shared/resources/resource-error";
import { resourceMessage } from "@/components/dialogs/resource-message";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useGainLossRequest } from "@/hooks/use-gain-loss-request";
import { fetchWithResourceErrors } from "@/shared/resources/resource-fetch";
import { getSelectedExplicitPeriodValue } from "@/shared/reporting/period";
import { COMPARISON_MONTHS } from "@/shared/reporting/comparison-periods";
import { COMPARISON_YEARS } from "@/shared/reporting/yearly-comparisons";
import { matchesComparisons } from "./yearly-history";
import type {
  HistoryScopedMetric,
  HistoryScopeSelection,
  HistoryViewSelection,
} from "@/shared/reporting/history-scope";
import type { UserLocale } from "@/user-locale";
import type { ReportPageViewProps } from "../-page-view";
import {
  matchesReportHistory,
  reportHasStarted,
  reportHistoryWindow,
  singleMonthHistoryRange,
  type ReportHistoryBatch,
} from "./monthly-history";

export const scopeKeys = {
  income: "incomeScope",
  expenses: "expenseScope",
  cashFlow: "cashFlowScope",
  gainsLosses: "gainLossScope",
  netWorth: "netWorthScope",
} as const;

type ScopeParams = Partial<
  Record<(typeof scopeKeys)[HistoryScopedMetric], HistoryScopeSelection>
>;

type HistoryWindow = {
  granularity: "month" | "year";
  annualReport?: true;
  includeValuation?: true;
  breakdown?: true;
  lifetimePeriod?: string;
  overviewRevision?: string | null;
  comparisonPeriod?: string;
  contextYearOffset?: number;
  comparisonMode?: ChosenComparison;
  pageSize: number;
  before?: string;
};
export type LoadReportHistory = (args: {
  data: ScopeParams &
    HistoryWindow & {
      accountBookId: string;
      locale: UserLocale;
      scopedMetric?: HistoryScopedMetric;
    };
  signal: AbortSignal;
  fetch: typeof fetchWithResourceErrors;
}) => Promise<ReportHistoryBatch>;

export type HistoryRequestProps = Pick<
  ReportPageViewProps,
  "accountBookId" | "overview"
> & {
  locale: UserLocale;
  loadHistory?: LoadReportHistory;
};

type Selection = HistoryViewSelection & { metric: HistoryScopedMetric };
type BatchKind =
  "rolling" | "annual" | "report" | "comparison" | "previousMonth";

function historyRange(
  overview: HistoryRequestProps["overview"],
  kind: BatchKind,
) {
  if (kind === "rolling") return rollingHistoryRange(overview);
  if (overview.multiYear && kind !== "comparison")
    return kind === "annual" && overview.multiYear.yearCount
      ? overview
      : undefined;
  return kind === "report" && overview.selectedGranularity === "month"
    ? { ...overview, periodDateRange: singleMonthHistoryRange(overview) }
    : overview;
}

export function matchesScope(
  batch: ReportHistoryBatch,
  metric?: HistoryScopedMetric,
  scope?: HistoryScopeSelection,
) {
  // The totals response feeds all nine metrics. Never reuse a scoped
  // series as a book total, even if its dates and revision match.
  return metric
    ? batch.scopeSelection[metric] === scope
    : Object.values(batch.scopeSelection).every((value) => value === "total");
}

export function useReportHistory(
  { accountBookId, overview, locale, loadHistory }: HistoryRequestProps,
  kind: BatchKind,
  selection?: Selection,
  enabled = true,
  comparisonMode?: ChosenComparison,
) {
  const { t } = useTranslation("reports");
  const { t: translateResource } = useTranslation("mutation");
  const metric = selection?.metric;
  const scope = selection?.scope;
  const rolling = kind === "rolling";
  const range = useMemo(
    () => (rolling && !enabled ? undefined : historyRange(overview, kind)),
    [overview, kind, rolling, enabled],
  );
  const annual = kind === "annual" || (rolling && !!range?.multiYear);
  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!range || !loadHistory || (annual && !range.bookRevision))
        return null;
      const comparison = kind === "comparison" || kind === "previousMonth";
      const monthly = range.selectedGranularity === "month";
      const months = kind === "previousMonth" ? 1 : COMPARISON_MONTHS;
      const request = (window: HistoryWindow) => {
        signal.throwIfAborted();
        return loadHistory({
          data: {
            accountBookId,
            locale,
            ...(!annual && {
              includeValuation: true,
            }),
            ...window,
            ...(metric && { scopedMetric: metric, [scopeKeys[metric]]: scope }),
          },
          signal,
          fetch: fetchWithResourceErrors,
        });
      };
      try {
        if (annual)
          return await loadAnnualHistory(
            range,
            request,
            metric,
            scope,
            rolling
              ? "rolling"
              : metric === "income" || metric === "expenses"
                ? "category"
                : "actuals",
          );
        const window = comparison
          ? {
              granularity: monthly ? ("month" as const) : ("year" as const),
              comparisonPeriod: getSelectedExplicitPeriodValue(range),
              ...(comparisonMode && { comparisonMode }),
              pageSize: comparisonMode
                ? 1
                : monthly
                  ? months
                  : range.multiYear
                    ? 1
                    : COMPARISON_YEARS,
            }
          : { granularity: "month" as const, ...reportHistoryWindow(range) };
        const batch = await request(window);
        const matches = comparison
          ? matchesComparisons(range, batch, months, comparisonMode)
          : matchesReportHistory(range, batch);
        return matches && matchesScope(batch, metric, scope) ? batch : null;
      } catch (error) {
        if (resourceFailure(error)?.code === "history_revision_changed")
          return null;
        throw error;
      }
    },
    [
      accountBookId,
      locale,
      annual,
      rolling,
      range,
      loadHistory,
      metric,
      scope,
      kind,
      comparisonMode,
    ],
  );
  const source = useMemo(
    () => ({ overview, loadHistory }),
    [overview, loadHistory],
  );
  return useGainLossRequest({
    enabled: enabled && !!loadHistory && !!range && reportHasStarted(overview),
    scopeKey: JSON.stringify([
      accountBookId,
      locale,
      metric,
      scope,
      kind,
      comparisonMode,
    ]),
    refreshKey: source,
    load,
    errorMessage: (resource) =>
      resourceMessage(resource?.code, translateResource) ??
      (rolling
        ? t("reports:historyRollingFailed")
        : kind === "annual" || kind === "comparison" || kind === "previousMonth"
          ? t("reports:historyFailed")
          : t("reports:monthlyFailed")),
  });
}
