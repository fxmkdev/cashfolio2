import { getReportDetailPeriods } from "../../-detail-periods";
import { titleNames } from "../../../-route-helpers";
import { useLedgerNavigationState } from "@/hooks/use-ledger-navigation-state";
import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy } from "react";
import { useTranslation } from "react-i18next";
import { getPeriodGainLossReconciliationPageData } from "@/server/period-gain-loss-reconciliation";
import { createDocumentTitleHead } from "@/shared/navigation/document-title";
import { DEFAULT_PERIOD_VALUE } from "@/shared/reporting/period";
import {
  getPeriodValue,
  parsePeriodSearch,
} from "@/shared/reporting/report-period-search";
import { getGainLossReconciliationPageTitle } from "./-page-title";
import { parseMultiYearRequest } from "@/shared/reporting/multi-year-period";
import { getReportPeriodLabel } from "../../-selector/-period-label";

const GainLossReconciliationPageView = lazy(async () => {
  const module = await import("./-page-view");
  return { default: module.GainLossReconciliationPageView };
});

export const Route = createFileRoute(
  "/$accountBookId/report/gains-losses/$accountId",
)({
  validateSearch: parsePeriodSearch,
  loaderDeps: ({ search }) => ({
    period: getPeriodValue(search),
  }),
  loader: async ({
    abortController,
    params: { accountBookId, accountId },
    deps: { period },
  }) => {
    const { getAuthenticatedUserLocale } =
      await import("@/server/user-profile");
    const userLocale = await getAuthenticatedUserLocale();
    return getPeriodGainLossReconciliationPageData({
      signal: abortController.signal,
      data: {
        accountBookId,
        accountId,
        period,
        locale: userLocale,
      },
    });
  },
  head: ({ loaderData, match, matches }) => {
    const names = titleNames(matches, match.context.i18n.language);
    return createDocumentTitleHead(
      getGainLossReconciliationPageTitle(
        loaderData?.reconciliation,
        match.context.i18n.t,
        names,
      ),
    );
  },
  component: GainLossReconciliationPage,
});

function GainLossReconciliationPage() {
  const { t } = useTranslation();
  const ledgerNavigationState = useLedgerNavigationState();
  const { accountBookId, accountId } = Route.useParams();
  const selectedPeriodValue = getPeriodValue(Route.useSearch());
  const pageData = Route.useLoaderData();
  const reconciliation = pageData.reconciliation;
  const navigate = Route.useNavigate();
  const explicitLedgerPeriodValue = reconciliation
    ? getReportDetailPeriods({
        ...reconciliation,
        minBookingDate: reconciliation.periodBounds.minBookingDate,
      }).ledger
    : undefined;

  return (
    <Suspense fallback={null}>
      <GainLossReconciliationPageView
        accountBookId={accountBookId}
        reportPeriodLabel={getReportPeriodLabel(
          pageData.reportPeriodLabel,
          t,
          !!parseMultiYearRequest(pageData.reportPeriodValue),
          pageData.reportPeriodValue === "all-time",
        )}
        reportPeriodValue={pageData.reportPeriodValue}
        selectedPeriodValue={selectedPeriodValue}
        reconciliation={reconciliation}
        onPeriodChange={(nextPeriodValue) => {
          navigate({
            to: "/$accountBookId/report/gains-losses/$accountId",
            params: { accountBookId, accountId },
            search: (previousSearch) => ({
              ...previousSearch,
              period:
                nextPeriodValue === DEFAULT_PERIOD_VALUE
                  ? undefined
                  : nextPeriodValue,
            }),
          });
        }}
        onOpenRecordedTransaction={(transactionId) => {
          if (!explicitLedgerPeriodValue) return;
          navigate({
            to: "/$accountBookId/transactions",
            params: { accountBookId },
            search: { period: explicitLedgerPeriodValue, transactionId },
          });
        }}
        onOpenEventTransaction={(transactionId) => {
          if (!explicitLedgerPeriodValue) {
            return;
          }
          if (reconciliation?.target.isVirtual) {
            navigate({
              to: "/$accountBookId/transactions",
              params: { accountBookId },
              search: { period: explicitLedgerPeriodValue, transactionId },
            });
            return;
          }
          navigate({
            to: "/$accountBookId/$accountId",
            state: ledgerNavigationState,
            params: {
              accountBookId,
              accountId,
            },
            search: {
              period: explicitLedgerPeriodValue,
              transactionId,
            },
          });
        }}
      />
    </Suspense>
  );
}
