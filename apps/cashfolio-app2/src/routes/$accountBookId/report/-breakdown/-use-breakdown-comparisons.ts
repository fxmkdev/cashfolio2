import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useGainLossRequest } from "@/hooks/use-gain-loss-request";
import { useReportLabels } from "@/hooks/use-report-labels";
import type { getBreakdownComparisons } from "@/server/period";
import {
  flowComparisonPeriods,
  type FlowComparisonMode,
} from "@/shared/reporting/comparison-periods";
import { fetchWithResourceErrors } from "@/shared/resources/resource-fetch";
import { resourceMessage } from "@/components/dialogs/resource-message";
import { priorWindows } from "../-history/yearly-history";
import { flowCaption } from "../-summary-comparisons";
import type { ReportPageViewProps } from "../-page-view";
import type { ComparisonMode } from "../-selector/-page-session-state";
import {
  matchesBreakdownReport,
  useBreakdownAverages,
  type CategoryAverages,
} from "./-use-breakdown-averages";
import type { BreakdownChartType, BreakdownType } from "./-breakdown-types";
import { comparisonTree } from "./-breakdown-table-rows";

type Batch = Awaited<ReturnType<typeof getBreakdownComparisons>>;
export type LoadBreakdownComparisons = (args: {
  data: { accountBookId: string; period: string; mode: FlowComparisonMode };
  signal: AbortSignal;
  fetch: typeof fetchWithResourceErrors;
}) => Promise<Batch>;

export type BreakdownComparison = {
  sharedAverage?: boolean;
  label: string;
  caption: string;
  previousPeriod?: string;
  values?: CategoryAverages;
};

type ComparisonInputs = Pick<
  ReportPageViewProps,
  | "accountBookId"
  | "overview"
  | "loadBreakdownComparisons"
  | "loadBreakdownAverages"
> & {
  session: {
    ready: boolean;
    comparison: ComparisonMode;
    selectedBreakdown: BreakdownType;
    selectedChartType: BreakdownChartType;
  };
  userLocale: string;
};

function useComparisonRequest({
  accountBookId,
  overview,
  loadBreakdownComparisons,
  loadBreakdownAverages,
  session,
}: ComparisonInputs) {
  const { t } = useTranslation("reports");
  const { t: translateResource } = useTranslation("mutation");
  const mode =
    session.ready && loadBreakdownComparisons ? session.comparison : "off";
  const side = session.selectedBreakdown;
  const sharedAverage =
    mode === "average" &&
    overview.selectedGranularity !== "month" &&
    !!loadBreakdownAverages;
  const periods = useMemo(
    () =>
      mode === "off"
        ? []
        : flowComparisonPeriods(
            priorWindows(overview),
            overview.minBookingDate,
            mode,
          ),
    [overview, mode],
  );
  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!loadBreakdownComparisons || mode === "off") return null;
      const batch = await loadBreakdownComparisons({
        data: { accountBookId, period: overview.selectedPeriodValue, mode },
        signal,
        fetch: fetchWithResourceErrors,
      });
      if (
        !matchesBreakdownReport(overview, batch) ||
        batch.mode !== mode ||
        batch.averages?.count !== periods.length ||
        batch.periods?.length !== periods.length ||
        !batch.periods.every(
          ({ from, to, periodValue }, i) =>
            from === periods[i].from &&
            to === periods[i].to &&
            periodValue === periods[i].periodValue,
        )
      )
        return null;
      return batch;
    },
    [loadBreakdownComparisons, mode, overview, periods, accountBookId],
  );
  const request = useGainLossRequest({
    enabled: !sharedAverage && side !== "cashFlow" && periods.length > 0,
    scopeKey: JSON.stringify([accountBookId, mode]),
    refreshKey: overview,
    load,
    errorMessage: (resource) =>
      resourceMessage(resource?.code, translateResource) ??
      t("reports:breakdownComparisonFailed"),
  });

  return { mode, side, periods, request, sharedAverage };
}

function useCategoryRequests(inputs: ComparisonInputs) {
  const { overview } = inputs;
  const state = useComparisonRequest(inputs);
  const { side, sharedAverage, request, periods } = state;
  const active =
    side === "expense" ? overview.expenseBreakdown : overview.incomeBreakdown;
  const baseline =
    side === "cashFlow" ? undefined : request.data?.averages?.[side];
  const averages = useBreakdownAverages({
    ...inputs,
    sharedAverage,
    hasChartRows: baseline
      ? !!(
          active.tableHierarchy?.length ||
          active.unvaluedRows?.length ||
          baseline.rows.length ||
          active.hierarchy.length
        )
      : active.hierarchy.length > 0,
  });
  // Yearly History and the year/rolling flow comparison use the same cutoffs.
  if (!sharedAverage || !averages) return { ...state, averages };
  const data = averages.data?.averages;
  const matches = !periods.length
    ? !data
    : data?.count === periods.length &&
      data.ranges.length === periods.length &&
      data.ranges.every(
        ({ from, to }, i) =>
          from.slice(0, 10) === periods[i].from &&
          to.slice(0, 10) === periods[i].to,
      );
  const verified =
    averages.data && !matches ? { ...averages, data: null } : averages;
  return { ...state, averages: verified, request: verified };
}

export function useCategoryComparisons(inputs: ComparisonInputs) {
  const { overview, session, userLocale } = inputs;
  const { t } = useTranslation("reports");
  const { labelFor } = useReportLabels();
  const { mode, side, periods, request, sharedAverage, averages } =
    useCategoryRequests(inputs);
  const batch = request.data?.averages;
  const trees = useMemo(
    () => ({
      expense: comparisonTree(
        overview.expenseBreakdown,
        batch?.expense,
        labelFor,
      ),
      income: comparisonTree(overview.incomeBreakdown, batch?.income, labelFor),
    }),
    [overview, batch, labelFor],
  );
  const comparison = useMemo<BreakdownComparison | undefined>(
    () =>
      mode !== "off" && side !== "cashFlow"
        ? {
            sharedAverage,
            label:
              mode === "previous"
                ? t("calendar:previousPeriod")
                : sharedAverage && periods.length
                  ? t("reports:yearlyAverage", { count: periods.length })
                  : t("reports:historicalAverage"),
            caption: flowCaption(
              mode,
              periods,
              overview.selectedGranularity === "month",
              new Intl.DateTimeFormat(userLocale, {
                timeZone: "UTC",
                dateStyle: "medium",
              }),
              t,
            ),
            previousPeriod:
              mode === "previous" ? periods.at(-1)?.periodValue : undefined,
            values: batch?.[side],
          }
        : undefined,
    [
      side,
      mode,
      periods,
      overview.selectedGranularity,
      userLocale,
      t,
      batch,
      sharedAverage,
    ],
  );
  // Cash Flow suspends the request. Keep prior-only paths until both trees are known.
  const pendingComparison = !session.ready || (periods.length > 0 && !batch);
  return { comparison, trees, request, pendingComparison, averages };
}
