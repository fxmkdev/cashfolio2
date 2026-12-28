import { resourceMessage } from "@/components/dialogs/resource-message";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useGainLossRequest } from "@/hooks/use-gain-loss-request";
import { fetchWithResourceErrors } from "@/shared/resources/resource-fetch";
import type {
  HistoryScopedMetric,
  HistoryScopeSelection,
  HistoryViewSelection,
} from "@/shared/reporting/history-scope";
import type { UserLocale } from "@/user-locale";
import type { ReportPageViewProps } from "../-page-view";
import {
  matchesReportHistory,
  reportHistoryWindow,
  type ReportHistoryBatch,
} from "./monthly-history";

const scopeKeys = {
  income: "incomeScope",
  expenses: "expenseScope",
  cashFlow: "cashFlowScope",
  gainsLosses: "gainLossScope",
  netWorth: "netWorthScope",
} as const;

type ScopeParams = Partial<
  Record<(typeof scopeKeys)[HistoryScopedMetric], HistoryScopeSelection>
>;

export type LoadReportHistory = (args: {
  data: ScopeParams & {
    accountBookId: string;
    locale: UserLocale;
    granularity: "month";
    pageSize: number;
    before?: string;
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
  loadHistory: LoadReportHistory;
};

// Keep the original batch for the picker and all totals. A scoped response
// replaces the selected metric in every point, so it cannot serve as a total.
export function useReportHistory(
  { accountBookId, overview, locale, loadHistory }: HistoryRequestProps,
  selection?: HistoryViewSelection & { metric: HistoryScopedMetric },
  enabled = true,
) {
  const { t } = useTranslation("reports");
  const { t: translateResource } = useTranslation("mutation");
  const metric = selection?.metric;
  const scope = selection?.scope;
  const load = useCallback(
    async (signal: AbortSignal) => {
      const batch = await loadHistory({
        data: {
          accountBookId,
          locale,
          granularity: "month",
          ...reportHistoryWindow(overview),
          ...(metric && { scopedMetric: metric, [scopeKeys[metric]]: scope }),
        },
        signal,
        fetch: fetchWithResourceErrors,
      });
      if (!matchesReportHistory(overview, batch)) return null;
      // The totals response feeds all nine metrics. Never reuse a scoped
      // series as a book total, even if its dates and revision match.
      if (
        metric
          ? batch.scopeSelection[metric] !== scope
          : Object.values(batch.scopeSelection).some(
              (value) => value !== "total",
            )
      )
        return null;
      return batch;
    },
    [accountBookId, locale, overview, loadHistory, metric, scope],
  );
  return useGainLossRequest({
    enabled,
    scopeKey: JSON.stringify([accountBookId, locale, metric, scope]),
    refreshKey: overview,
    load,
    errorMessage: (resource) =>
      resourceMessage(resource?.code, translateResource) ??
      t("reports:monthlyFailed"),
  });
}
