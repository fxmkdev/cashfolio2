import { parseMultiYearRequest } from "@/shared/reporting/multi-year-period";
import { getPeriodHistory } from "@/server/period-history";
import { useLedgerNavigationState } from "@/hooks/use-ledger-navigation-state";
import {
  createFileRoute,
  Outlet,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { Suspense, lazy, useCallback, useMemo } from "react";
import { buildHistoryAccountDrillNavigation } from "@/shared/reporting/history-account-drilldown";
import type {
  HistoryReturn,
  HistoryNavigation,
} from "./-history/point-navigation";
import {
  getBreakdownAverages,
  getBreakdownComparisons,
  getFundTransactions,
  getPeriodOverview,
} from "@/server/period";
import { createDocumentTitleHead } from "@/shared/navigation/document-title";
import { getReportPeriodLabel } from "./-selector/-period-label";
import { getReportDetailPeriods } from "./-detail-periods";
import {
  buildNetWorthReconciliationModel,
  getBaselineSource,
} from "./-net-worth/-net-worth-reconciliation";
import {
  getPeriodValue,
  parsePeriodSearch,
} from "@/shared/reporting/report-period-search";

const ReportPageView = lazy(async () => {
  const module = await import("./-page-view");
  return { default: module.ReportPageView };
});

export const Route = createFileRoute("/$accountBookId/dashboard")({
  validateSearch: parsePeriodSearch,
  ssr: ({ search }) =>
    search.status !== "success" ||
    !parseMultiYearRequest(search.value.period ?? ""),
  loaderDeps: ({ search }) => ({
    period: getPeriodValue(search),
  }),
  loader: async ({
    abortController,
    params: { accountBookId },
    deps: { period },
  }) => {
    const { getAuthenticatedUserLocale } =
      await import("@/server/user-profile");
    const userLocale = await getAuthenticatedUserLocale();
    const overview = await getPeriodOverview({
      signal: abortController.signal,
      data: {
        accountBookId,
        period,
        locale: userLocale,
      },
    });
    const netWorthReconciliation = buildNetWorthReconciliationModel({
      baselineNetWorth: overview.flowOfFunds.all.opening,
      baselineSource: getBaselineSource(
        overview.periodDateRange.from,
        overview.minBookingDate,
      ),
      currentNetWorth: overview.stats.endOfPeriodNetWorth,
      totalReturn: overview.stats.totalReturn,
    });

    return { overview, netWorthReconciliation };
  },
  head: ({ loaderData, match }) =>
    createDocumentTitleHead(
      loaderData &&
        getReportPeriodLabel(
          loaderData.overview.selectedPeriodLabel,
          match.context.i18n.t,
          !!loaderData.overview.multiYear,
          loaderData.overview.multiYear?.lifetime === "all-time",
        ),
    ),
  component: ReportLayout,
});

function ReportLayout() {
  return <Outlet />;
}

// Back can remount the report (ledger) or reuse it (another period).
// Keep a bounded set of client-only snapshots, keyed by the actual source entry.
const historyReturns = new Map<string, HistoryReturn>();

function useHistoryNavigation(
  accountBookId: string,
  selectedPeriodValue: string,
  revision: string | null,
): HistoryNavigation {
  const ledgerNavigationState = useLedgerNavigationState();
  const navigate = useNavigate({ from: "/$accountBookId/dashboard" });
  const entry = useRouterState({
    select: (state) => state.location.state.__TSR_key,
  });
  const key =
    entry &&
    JSON.stringify([accountBookId, selectedPeriodValue, entry, revision]);
  const restore = useMemo(
    () => (key ? historyReturns.get(key) : undefined),
    [key],
  );
  // Keep an undisturbed entry across Forward and Back. Only a user change
  // to this view invalidates its saved selection.
  const discard = useCallback(() => {
    if (key) historyReturns.delete(key);
  }, [key]);
  return {
    restore,
    discard,
    restoreKey: restore ? key : undefined,
    open(source, target) {
      if (key) {
        historyReturns.set(key, source);
        if (historyReturns.size > 50)
          historyReturns.delete(historyReturns.keys().next().value!);
      }
      if (!target) {
        void navigate({
          to: "/$accountBookId/dashboard",
          params: { accountBookId },
          search: { period: source.period },
        });
        return;
      }
      const destination = buildHistoryAccountDrillNavigation({
        accountBookId,
        target,
        periodValue: source.period,
      });
      if (destination)
        void navigate({
          ...destination,
          state: target.kind === "ledger" ? ledgerNavigationState : undefined,
        });
    },
  };
}

export function ReportPageContent() {
  const ledgerNavigationState = useLedgerNavigationState();
  const { accountBookId } = Route.useParams();
  const { period: selectedPeriodValue } = Route.useLoaderDeps();
  const { overview, netWorthReconciliation } = Route.useLoaderData();
  const navigate = useNavigate({ from: "/$accountBookId/dashboard" });
  const detail = getReportDetailPeriods(overview);
  const historyNavigation = useHistoryNavigation(
    accountBookId,
    selectedPeriodValue,
    overview.bookRevision,
  );
  return (
    <Suspense fallback={null}>
      <ReportPageView
        accountBookId={accountBookId}
        overview={overview}
        selectedPeriodValue={selectedPeriodValue}
        netWorthReconciliation={netWorthReconciliation}
        onPeriodChange={(nextPeriodValue) =>
          navigate({
            resetScroll: false,
            search: (previousSearch) => ({
              ...previousSearch,
              period: nextPeriodValue,
            }),
          })
        }
        loadHistory={getPeriodHistory}
        historyNavigation={historyNavigation}
        loadFundTransactions={getFundTransactions}
        loadBreakdownAverages={getBreakdownAverages}
        loadBreakdownComparisons={getBreakdownComparisons}
        onFundTransaction={(transactionId, date) =>
          navigate({
            to: "/$accountBookId/transactions",
            params: { accountBookId },
            search: {
              transactionId,
              period: detail.transaction(date),
            },
          })
        }
        onBreakdownAccountDoubleClick={(accountId, period) =>
          navigate({
            to: "/$accountBookId/$accountId",
            state: ledgerNavigationState,
            params: { accountBookId, accountId },
            search: {
              period: period ?? detail.ledger,
            },
          })
        }
        onGainLossUnitAccountDoubleClick={(accountId) =>
          navigate({
            to: "/$accountBookId/dashboard/gains-losses/$accountId",
            params: { accountBookId, accountId },
            search: {
              period: detail.reconciliation,
            },
          })
        }
      />
    </Suspense>
  );
}
