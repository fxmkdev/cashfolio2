import { parseMultiYearRequest } from "@/shared/reporting/multi-year-period";
import { pendingImport } from "../-import-arrival";
import {
  LedgerLoadError,
  ImportArrival,
} from "./-statement-import/confirmed-import";
import { titleNames } from "../-route-helpers";
import { useBookNames } from "@/book-names-context";
import { useTranslation } from "react-i18next";
import {
  isIncomeAccount,
  isExpenseAccount,
} from "@/shared/accounts/account-utils";
import {
  parseLedgerReturnTarget,
  ledgerReturnSection,
  getLedgerReturnDelta,
} from "@/shared/navigation/ledger-navigation";
import {
  isBalanceAccount,
  getAccountManagementDestination,
} from "@/shared/accounts/account-presentation";
import { AccountGainLossSection } from "@/components/gain-loss/account-gain-loss-section";
import {
  createFileRoute,
  Outlet,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { Suspense, lazy, useCallback, useMemo } from "react";
import { useTransactionScroll } from "@/hooks/use-transaction-scroll";
import {
  isLedgerPeriodFilterAvailable,
  loadLedgerPageData,
} from "./-ledger/page-loader";
import { createDocumentTitleHead } from "@/shared/navigation/document-title";
import { useUserLocale } from "@/user-locale-context";
import { useLedgerPageController } from "./-ledger/page-controller";
import { PeriodFilterAction } from "@/components/period-filter/period-filter-action";
import { useExplicitPeriodFilter } from "@/components/period-filter/use-explicit-period-filter";
import {
  parseLedgerExplicitPeriod,
  parseLedgerSearch,
  type LedgerRow,
} from "./-ledger/page-types";
import { clampLedgerExplicitPeriodToBounds } from "./-ledger/explicit-period-bounds";
import { resolvePeriodFilterMinBookingDate } from "./-ledger/period-filter-min-booking-date";
import {
  buildLedgerAccountSwitcherData,
  buildLedgerCategorySwitcherData,
} from "./-ledger/account-switcher-data";

const LedgerPageView = lazy(async () => {
  const module = await import("./-ledger/page-view");
  return { default: module.LedgerPageView };
});

export const Route = createFileRoute("/$accountBookId/$accountId")({
  validateSearch: parseLedgerSearch,
  ssr: ({ search }) =>
    search.status !== "success" ||
    !parseMultiYearRequest(search.value.period ?? ""),
  loaderDeps: ({ search }) => ({
    period: search.period,
  }),
  shouldReload: ({ location }) => (pendingImport(location) ? true : undefined),
  loader: async ({
    abortController,
    location,
    params: { accountBookId, accountId },
    deps: { period },
  }) => {
    const page = await loadLedgerPageData(
      { accountBookId, accountId, period },
      abortController.signal,
    );
    const loadedImportId = pendingImport(location);
    if (loadedImportId && page?.account?.id !== accountId)
      throw new Error("Missing ledger response");
    return { ...page, loadedImportId };
  },
  head: ({ loaderData, matches, match }) => {
    const account = loaderData?.account;
    const names = titleNames(matches, match.context.i18n.language);
    return createDocumentTitleHead(
      account
        ? (names?.account(account.id, account.name) ?? account.name)
        : undefined,
    );
  },
  component: LedgerLayout,
  errorComponent: LedgerLoadError,
});

function LedgerLayout() {
  const pending = useRouterState({
    select: (state) => pendingImport(state.location),
  });
  const loaded = Route.useLoaderData({
    select: (data) => data?.loadedImportId,
  });
  if (pending)
    return <ImportArrival loadedId={pending === loaded ? loaded : undefined} />;
  return <Outlet />;
}

export function LedgerPageContent() {
  const loaderData = Route.useLoaderData();
  const { accountBookId, accountId } = Route.useParams();
  const { transactionId, period } = Route.useSearch();
  const router = useRouter();
  const userLocale = useUserLocale();
  const location = useRouterState({ select: (state) => state.location });
  const returnTarget = parseLedgerReturnTarget(
    location.state.ledgerReturnTarget,
    accountBookId,
  );
  const returnNavigation =
    !isBalanceAccount(loaderData.account) &&
    returnTarget &&
    ledgerReturnSection(returnTarget.href) !== "Categories"
      ? {
          target: returnTarget,
          onReturn: () => {
            const delta = getLedgerReturnDelta(
              returnTarget,
              location.state.__TSR_index,
            );
            if (delta != null) router.history.go(delta);
            else
              void router.navigate({ href: returnTarget.href, replace: true });
          },
        }
      : undefined;
  const isPeriodFilterAvailable = isLedgerPeriodFilterAvailable(
    loaderData.account,
  );

  const navigate = Route.useNavigate();
  const { pendingScrollRef, handleRowDataUpdated } =
    useTransactionScroll<LedgerRow>(transactionId, navigate);
  const maxDate = useMemo(
    () => new Date(loaderData.periodBounds.maxDate),
    [loaderData.periodBounds.maxDate],
  );
  const currentDate = useMemo(
    () => new Date(loaderData.periodBounds.currentDate),
    [loaderData.periodBounds.currentDate],
  );
  const accountBookMinBookingDate = useMemo(
    () =>
      loaderData.periodBounds.minBookingDate
        ? new Date(loaderData.periodBounds.minBookingDate)
        : null,
    [loaderData.periodBounds.minBookingDate],
  );
  const firstAccountBookingDate = useMemo(
    () =>
      loaderData.firstBookingDate
        ? new Date(loaderData.firstBookingDate)
        : null,
    [loaderData.firstBookingDate],
  );
  const minBookingDate = useMemo(
    () =>
      resolvePeriodFilterMinBookingDate({
        accountType: loaderData.account.type,
        accountBookMinBookingDate,
        firstAccountBookingDate,
      }),
    [
      accountBookMinBookingDate,
      firstAccountBookingDate,
      loaderData.account.type,
    ],
  );
  const onPeriodChange = useCallback(
    (nextPeriodValue: string | undefined) => {
      navigate({
        state: true,
        search: (previousSearch) => ({
          ...previousSearch,
          period: nextPeriodValue,
          transactionId: undefined,
        }),
      });
    },
    [navigate],
  );
  const { selectedPeriod, hasPeriodFilter, setPeriodFilter, controls } =
    useExplicitPeriodFilter({
      available: isPeriodFilterAvailable,
      period,
      locale: userLocale,
      parsePeriod: parseLedgerExplicitPeriod,
      clampPeriod: clampLedgerExplicitPeriodToBounds,
      clampMinDate: accountBookMinBookingDate,
      navigationMinDate: minBookingDate,
      maxDate,
      currentDate,
      allowClear: true,
      onPeriodChange,
    });

  const viewProps = useLedgerPageController({
    loaderData,
    accountBookId,
    hasPeriodFilter,
    selectedPeriodValue: selectedPeriod?.value,
    setPeriodFilter,
    pendingScrollRef,
    invalidate: () => {
      router.invalidate();
    },
    onAccountDeleted: ({ tab, mode }) =>
      navigate({
        ...getAccountManagementDestination(
          { ...loaderData.account, isActive: mode === "active" },
          tab,
        ),
        params: { accountBookId },
      }),
    onOpenImportPage: () =>
      navigate({
        to: "/$accountBookId/$accountId/import-statement",
        params: { accountBookId, accountId },
        search: { period: selectedPeriod?.value },
      }),
  });

  const names = useBookNames();
  const { t } = useTranslation("accounts");
  const isCategory =
    isIncomeAccount(loaderData.account) || isExpenseAccount(loaderData.account);
  const accountSwitcherTree = useMemo(() => {
    if (isCategory)
      return buildLedgerCategorySwitcherData({
        accounts: loaderData.accounts,
        names,
        income: t("income"),
        expenses: t("expenses"),
      });
    if (isBalanceAccount(loaderData.account))
      return buildLedgerAccountSwitcherData({
        accounts: loaderData.accounts,
        groups: loaderData.navigationGroups,
        names,
      });
  }, [isCategory, loaderData, names, t]);

  return (
    <Suspense fallback={null}>
      <LedgerPageView
        gainLossSection={
          loaderData.showGainLoss ? (
            <AccountGainLossSection
              accountBookId={accountBookId}
              accountId={accountId}
              period={selectedPeriod?.value}
              refreshKey={loaderData}
              onOpenTransaction={(transactionId) => {
                void navigate({
                  state: true,
                  search: (previous) => ({
                    ...previous,
                    period: undefined,
                    transactionId,
                  }),
                });
              }}
            />
          ) : undefined
        }

        {...viewProps}
        accountSwitcher={
          accountSwitcherTree
            ? {
                tree: accountSwitcherTree,
                onSelectAccount: (nextAccountId) => {
                  pendingScrollRef.current = undefined;
                  void navigate({
                    to: "/$accountBookId/$accountId",
                    params: { accountBookId, accountId: nextAccountId },
                    search: { period: selectedPeriod?.value },
                    state: {
                      ledgerReturnTarget: isCategory
                        ? (returnTarget ?? undefined)
                        : undefined,
                    },
                  });
                },
              }
            : undefined
        }
        returnNavigation={returnNavigation}
        onManageCategory={
          isCategory
            ? () =>
                void navigate({
                  ...getAccountManagementDestination(
                    viewProps.account,
                    viewProps.backTab,
                  ),
                  params: { accountBookId },
                })
            : undefined
        }
        periodFilterControls={
          isPeriodFilterAvailable ? (
            <PeriodFilterAction {...controls} />
          ) : undefined
        }
        onRowDataUpdated={handleRowDataUpdated}
      />
    </Suspense>
  );
}
