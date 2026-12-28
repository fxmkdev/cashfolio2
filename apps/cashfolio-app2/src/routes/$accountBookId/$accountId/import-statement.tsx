import { titleNames } from "../-route-helpers";
import { useBookNames } from "@/book-names-context";
import { useTranslation } from "react-i18next";
import { getBookRole } from "@/server/book-sharing";
import { transactionLimit } from "@/shared/resources/resource-limits";
import { useRefreshedMutationData } from "@/hooks/use-refreshed-mutation-data";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { notifications } from "@mantine/notifications";
import { Suspense, lazy, useMemo, useState } from "react";
import type { AccountOption } from "@/shared/accounts/account-options";
import { createAccountBookUnitUsage } from "@/shared/accounts/account-book-unit-usage";
import { createAccountOptions } from "@/shared/accounts/account-options";
import { createDocumentTitleHead } from "@/shared/navigation/document-title";
import { createTransactions } from "@/server/transactions";
import { loadLedgerPageData } from "./-ledger/page-loader";
import { parseLedgerSearch } from "./-ledger/page-types";
import type { TransactionMutationValues } from "@/shared/transactions/transaction-input";
import { getStatementImportSuccessLedgerSearch } from "./-statement-import/page-controller";
import {
  getStatementImportDisabledReason,
  shouldIncludeStatementImportAccountOption,
} from "./-statement-import";

const AccountStatementImportPageView = lazy(async () => {
  const module = await import("./-statement-import/page-view");
  return { default: module.AccountStatementImportPageView };
});

export const Route = createFileRoute(
  "/$accountBookId/$accountId/import-statement",
)({
  validateSearch: parseLedgerSearch,
  loaderDeps: ({ search }) => ({
    period: search.period,
  }),
  loader: async ({
    params: { accountBookId, accountId },
    deps: { period },
  }) => {
    if ((await getBookRole({ data: { accountBookId } })) !== "OWNER")
      throw redirect({
        to: "/$accountBookId/$accountId",
        params: { accountBookId, accountId },
        search: { period },
      });
    const data = await loadLedgerPageData({ accountBookId, accountId, period });
    if (getStatementImportDisabledReason(data.account)) {
      throw redirect({
        to: "/$accountBookId/$accountId",
        params: { accountBookId, accountId },
        search: { period },
      });
    }

    return data;
  },
  head: ({ loaderData, match, matches }) => {
    const names = titleNames(matches, match.context.i18n.language);
    return createDocumentTitleHead(
      loaderData
        ? match.context.i18n.t("statement:title", {
            name:
              names?.account(loaderData.account.id, loaderData.account.name) ??
              loaderData.account.name,
          })
        : match.context.i18n.t("statement:import"),
    );
  },
  component: StatementImportRoutePage,
});

function StatementImportRoutePage() {
  const { accountBookId, accountId } = Route.useParams();
  return <StatementImportAccountPage key={`${accountBookId}/${accountId}`} />;
}

function StatementImportAccountPage() {
  const { t } = useTranslation("notifications");
  const names = useBookNames();
  const sourceData = Route.useLoaderData();
  const { accountBookId, accountId } = Route.useParams();
  const { period } = Route.useSearch();
  const { data: loaderData, refresh: onRefreshConstraints } =
    useRefreshedMutationData(sourceData, () =>
      loadLedgerPageData({ accountBookId, accountId, period }),
    );
  const navigate = Route.useNavigate();
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isImportComplete, setIsImportComplete] = useState(false);
  const unitUsage = useMemo(
    () =>
      createAccountBookUnitUsage({
        referenceCurrency: loaderData.referenceCurrency,
        accounts: loaderData.accounts,
      }),
    [loaderData.accounts, loaderData.referenceCurrency],
  );
  const { t: translateAccount } = useTranslation("transactions");
  const accountOptions = useMemo<AccountOption[]>(
    () =>
      createAccountOptions(
        loaderData.accounts.map(names.accountWithPath),
        (account) =>
          shouldIncludeStatementImportAccountOption(account, accountId),
        translateAccount,
      ),
    [accountId, loaderData.accounts, translateAccount, names],
  );
  const accountBookStartDate = useMemo(
    () => new Date(loaderData.periodBounds.minBookingDate),
    [loaderData.periodBounds.minBookingDate],
  );

  async function handleImport(transactions: TransactionMutationValues[]) {
    if (transactions.length === 0) {
      return;
    }

    const limit = transactionLimit(transactions);
    if (limit) throw { code: "importLimit", limit };
    const createdTransactions = await createTransactions({
      data: {
        accountBookId,
        transactions,
      },
    });
    setIsImportComplete(true);
    const search = getStatementImportSuccessLedgerSearch({
      selectedPeriodValue: period,
      transactions,
      createdTransactions,
    });

    notifications.show({
      title: t("imported"),
      message: t("created", { count: transactions.length }),
      color: "green",
    });

    await router.invalidate();
    navigate({
      ignoreBlocker: true,
      to: "/$accountBookId/$accountId",
      params: { accountBookId, accountId },
      search,
    });
  }

  return (
    <Suspense fallback={null}>
      <AccountStatementImportPageView
        accountBookId={accountBookId}
        account={names.accountWithPath(loaderData.account)}
        statementImportCsvFormat={loaderData.account.statementImportCsvFormat!}
        accountBookStartDate={accountBookStartDate}
        accountOptions={accountOptions}
        unitUsage={unitUsage}
        isSubmitting={isSubmitting}
        isImportComplete={isImportComplete}
        period={period}
        onSubmittingChange={setIsSubmitting}
        onRefreshConstraints={onRefreshConstraints}
        onSubmit={handleImport}
      />
    </Suspense>
  );
}
