import { resourceMessage } from "@/components/dialogs/resource-message";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useGainLossRequest } from "@/hooks/use-gain-loss-request";
import { fetchWithResourceErrors } from "@/shared/resources/resource-fetch";
import { getSelectedExplicitPeriodValue } from "@/shared/reporting/period";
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
  earlierAverageRange,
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
    granularity: "month" | "year";
    comparisonPeriod?: string;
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
  mode: "monthly" | "yearly" = "monthly",
) {
  const yearly = mode === "yearly";
  const { t } = useTranslation("reports");
  const { t: translateResource } = useTranslation("mutation");
  const metric = selection?.metric;
  const scope = selection?.scope;
  const load = useCallback(
    async (signal: AbortSignal) => {
      async function loadRange(
        periodDateRange: typeof overview.periodDateRange,
      ) {
        const range = { ...overview, periodDateRange };
        const batch = await loadHistory({
          data: {
            accountBookId,
            locale,
            ...(yearly
              ? {
                  granularity: "year" as const,
                  comparisonPeriod: getSelectedExplicitPeriodValue(overview),
                  pageSize: COMPARISON_YEARS,
                }
              : {
                  granularity: "month" as const,
                  ...reportHistoryWindow(range),
                }),
            ...(metric && { scopedMetric: metric, [scopeKeys[metric]]: scope }),
          },
          signal,
          fetch: fetchWithResourceErrors,
        });
        if (
          !(yearly
            ? matchesComparisons(overview, batch)
            : matchesReportHistory(range, batch))
        )
          return null;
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
      }

      // The server merges scope options across each request. Keep the picker
      // tied to the report, even when the average includes the previous year.
      const prior =
        !yearly && metric !== "netWorth" && earlierAverageRange(overview);
      const [batch, earlier] = await Promise.all([
        loadRange(overview.periodDateRange),
        prior ? loadRange(prior) : undefined,
      ]);
      if (!batch || earlier === null) return null;
      return { ...batch, earlierPoints: earlier?.points ?? [] };
    },
    [accountBookId, locale, overview, loadHistory, metric, scope, yearly],
  );
  return useGainLossRequest({
    enabled,
    scopeKey: JSON.stringify([accountBookId, locale, metric, scope, yearly]),
    refreshKey: overview,
    load,
    errorMessage: (resource) =>
      resourceMessage(resource?.code, translateResource) ??
      (yearly ? t("reports:historyFailed") : t("reports:monthlyFailed")),
  });
}
