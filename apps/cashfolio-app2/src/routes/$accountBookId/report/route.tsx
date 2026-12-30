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
import {
  DEFAULT_PERIOD_VALUE,
  getSelectedExplicitPeriodValue,
} from "@/shared/reporting/period";
import {
  buildNetWorthReconciliationModel,
  getPreviousPeriodValue,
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
  loaderDeps: ({ search }) => ({
    period: getPeriodValue(search),
  }),
  loader: async ({ params: { accountBookId }, deps: { period } }) => {
    const { getAuthenticatedUserLocale } =
      await import("@/server/user-profile");
    const userLocale = await getAuthenticatedUserLocale();
    const overview = await getPeriodOverview({
      data: {
        accountBookId,
        period,
        locale: userLocale,
      },
    });
    const previous =
      overview.selectedGranularity === "multi-year"
        ? overview.periodDateRange.from > overview.minBookingDate
        : getPreviousPeriodValue({
            selectedGranularity: overview.selectedGranularity,
            selectedYear: overview.selectedYear,
            selectedMonth: overview.selectedMonth,
            minBookingDate: new Date(overview.minBookingDate),
          });
    const netWorthReconciliation = buildNetWorthReconciliationModel({
      baselineNetWorth: overview.flowOfFunds.all.opening,
      baselineSource: previous ? "previous-period" : "opening-balance",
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
  const explicitLedgerPeriodValue = getSelectedExplicitPeriodValue(overview);

  return (
    <Suspense fallback={null}>
      <ReportPageView
        accountBookId={accountBookId}
        overview={overview}
        selectedPeriodValue={selectedPeriodValue}
        netWorthReconciliation={netWorthReconciliation}
        onPeriodChange={(nextPeriodValue) =>
          navigate({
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
              period:
                date >= overview.periodDateRange.from &&
                date <= overview.periodDateRange.to
                  ? explicitLedgerPeriodValue
                  : date.slice(0, 7),
            },
          })
        }
        onBreakdownAccountDoubleClick={(accountId, period) =>
          navigate({
            to: "/$accountBookId/$accountId",
            state: ledgerNavigationState,
            params: { accountBookId, accountId },
            search: {
              period: period ?? explicitLedgerPeriodValue,
            },
          })
        }
        onGainLossUnitAccountDoubleClick={(accountId) =>
          navigate({
            to: "/$accountBookId/report/gains-losses/$accountId",
            params: { accountBookId, accountId },
            search: {
              period:
                overview.selectedGranularity === "rolling"
                  ? explicitLedgerPeriodValue
                  : selectedPeriodValue === DEFAULT_PERIOD_VALUE
                    ? undefined
                    : selectedPeriodValue,
            },
          })
        }
      />
    </Suspense>
  );
}
