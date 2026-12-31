import { parseMultiYearRequest } from "@/shared/reporting/multi-year-period";
import { getPeriodHistory } from "@/server/period-history";
import { useLedgerNavigationState } from "@/hooks/use-ledger-navigation-state";
import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { Suspense, lazy } from "react";
import {
  getBreakdownAverages,
  getBreakdownComparisons,
  getFundTransactions,
  getPeriodOverview,
} from "@/server/period";
import { createDocumentTitleHead } from "@/shared/navigation/document-title";
import { getReportPeriodLabel } from "./-selector/-period-label";
import { getReportDetailPeriods } from "./-detail-periods";
import { DEFAULT_PERIOD_VALUE } from "@/shared/reporting/period";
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

export const Route = createFileRoute("/$accountBookId/report")({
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

export function ReportPageContent() {
  const ledgerNavigationState = useLedgerNavigationState();
  const { accountBookId } = Route.useParams();
  const search = Route.useSearch();
  const selectedPeriodValue = getPeriodValue(search);
  const { overview, netWorthReconciliation } = Route.useLoaderData();
  const navigate = useNavigate({ from: "/$accountBookId/report" });
  const detail = getReportDetailPeriods(overview);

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
              period:
                nextPeriodValue === DEFAULT_PERIOD_VALUE
                  ? undefined
                  : nextPeriodValue,
            }),
          })
        }
        loadHistory={getPeriodHistory}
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
            to: "/$accountBookId/report/gains-losses/$accountId",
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
