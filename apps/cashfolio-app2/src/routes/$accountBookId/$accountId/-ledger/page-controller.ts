import { useBookNames, useRefreshBookNames } from "@/book-names-context";
import { transactionEditInput } from "@/shared/transactions/transaction-edit";
import type { SimpleTransactionValues } from "@/shared/transactions/transaction-input";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import { useTransactionWorkflow } from "./use-transaction-workflow";
import { useRefreshAssetClasses } from "@/classification-context";
import { useRefreshedMutationData } from "@/hooks/use-refreshed-mutation-data";
import { deleteTransactions, rebookBookings } from "@/server/transactions";
import { useBulkTransactionActions } from "@/hooks/use-bulk-transaction-actions";
import { useCallback, useMemo } from "react";
import { AccountType, EquityAccountSubtype } from "@/.prisma-client/enums";
import type { SimpleTransactionDraftValues } from "@/components/transactions/simple-transaction-modal";
import { createAccountBookUnitUsage } from "@/shared/accounts/account-book-unit-usage";
import {
  useLedgerAccountActions,
  type OnLedgerAccountDeleted,
} from "./use-ledger-account-actions";
import { useLedgerColumnDefs } from "./page-columns";
import { useLedgerAccountOptions } from "./page-account-options";
import { getUnitLabel } from "./page-data";
import { createUpdateTransactionPayloadFromSimpleValues } from "./page-edit-flow";
import { loadLedgerPageData } from "./page-loader";
import { createLedgerMutationActions } from "./page-mutation-actions";
import { useLedgerRebookFlow } from "./page-rebook-flow";
import { getStatementImportDisabledReason } from "../-statement-import";
import type {
  LedgerPageLoaderData,
  LedgerPageViewProps,
} from "./page-view.types";

type LedgerPageControllerArgs = {
  loaderData: LedgerPageLoaderData;
  accountBookId: string;
  hasPeriodFilter: boolean;
  selectedPeriodValue?: string;
  setPeriodFilter: (nextPeriodValue: string | undefined) => void;
  pendingScrollRef: { current: string | undefined };
  invalidate: () => void;
  onAccountDeleted: OnLedgerAccountDeleted;
  onOpenImportPage: () => void;
};

function useLedgerSource(args: LedgerPageControllerArgs) {
  const refreshAssetClasses = useRefreshAssetClasses();
  const refreshNames = useRefreshBookNames();
  const { data: source, refresh: refreshPageConstraints } =
    useRefreshedMutationData(args.loaderData, () =>
      loadLedgerPageData({
        accountBookId: args.accountBookId,
        accountId: args.loaderData.account.id,
        period: args.selectedPeriodValue,
      }),
    );
  const names = useBookNames();
  const loaderData = useMemo(
    () => ({
      ...source,
      account: names.accountWithPath(source.account),
      accounts: source.accounts.map(names.accountWithPath),
      rows: source.rows.map((row) => ({
        ...row,
        counterpartyAccounts: row.counterpartyAccounts.map(names.accountLabel),
      })),
    }),
    [source, names],
  );
  const onRefreshConstraints = useCallback(async () => {
    await Promise.all([
      refreshPageConstraints(),
      refreshAssetClasses(),
      refreshNames(),
    ]);
  }, [refreshPageConstraints, refreshAssetClasses, refreshNames]);
  return { loaderData, onRefreshConstraints };
}

export function useLedgerPageController(
  args: LedgerPageControllerArgs,
): Omit<LedgerPageViewProps, "onRowDataUpdated"> {
  const { loaderData, onRefreshConstraints } = useLedgerSource(args);
  const { account, accounts, accountGroups, existingNodes } = loaderData;
  const unitUsage = useMemo(
    () =>
      createAccountBookUnitUsage({
        referenceCurrency: loaderData.referenceCurrency,
        accounts,
      }),
    [accounts, loaderData.referenceCurrency],
  );

  const workflow = useTransactionWorkflow(
    `${args.accountBookId}:${account.id}`,
    account.id,
  );
  const {
    editingTransactionData,
    editingSimpleInitialValues,
    createSplitInitialValues,
    createSimpleInitialValues,
  } = workflow;
  const accountActions = useLedgerAccountActions({
    accountBookId: args.accountBookId,
    loaderData,
    invalidate: args.invalidate,
    onAccountDeleted: args.onAccountDeleted,
    onRefreshConstraints,
    dismissTransaction: workflow.dismiss,
  });

  const {
    allAccountOptions,
    accountOptions,
    editAccountOptions,
    simpleCounterAccountOptions,
    currentAccountLabel,
    currentAccountOption,
    editSimpleCounterAccountOptions,
    simpleTransactionDisabledReason,
  } = useLedgerAccountOptions({
    account,
    accounts,
    editingTransactionData: editingTransactionData ?? createSplitInitialValues,
    editingSimpleInitialValues:
      editingSimpleInitialValues ?? createSimpleInitialValues,
  });

  const bulkActions = useLedgerBulkActions({
    accountBookId: args.accountBookId,
    selectedPeriodValue: args.selectedPeriodValue,
    invalidate: args.invalidate,
    loaderData,
    accountOptions,
    onRefreshConstraints,
    dismissTransaction: workflow.dismiss,
  });

  const actions = createLedgerMutationActions({
    accountBookId: args.accountBookId,
    accountId: account.id,
    selectedPeriodValue: args.selectedPeriodValue,
    setPeriodFilter: args.setPeriodFilter,
    invalidate: args.invalidate,
    pendingScrollRef: args.pendingScrollRef,
    state: workflow,
  });

  const currentAccountForSimpleTransaction = {
    id: currentAccountOption.value,
    unit: currentAccountOption.unit,
    currency: currentAccountOption.currency,
    cryptocurrency: currentAccountOption.cryptocurrency,
    symbol: currentAccountOption.symbol,
    tradeCurrency: currentAccountOption.tradeCurrency,
  };

  const handleSwitchCreateToSplit = (draft: SimpleTransactionDraftValues) =>
    workflow.switchCreateToSplit(draft, {
      allAccountOptions,
      currentAccount: currentAccountForSimpleTransaction,
    });
  const { t } = useTranslation("transactions");
  function reportLoadFailure() {
    notifications.show({ color: "red", message: t("loadFailure") });
  }
  const loadTransaction = (intent: "edit" | "copy", transactionId: string) =>
    workflow
      .loadTransaction(
        intent,
        () =>
          actions.getTransaction({
            data: { transactionId, accountBookId: args.accountBookId },
          }),
        simpleTransactionDisabledReason === null,
        [currentAccountOption, ...allAccountOptions],
      )
      .catch(reportLoadFailure);
  const handleEditClick = (transactionId: string) =>
    loadTransaction("edit", transactionId);
  const handleUpdateSimpleTransaction = async (
    values: SimpleTransactionValues,
  ) => {
    if (!editingTransactionData) return;

    const payload = createUpdateTransactionPayloadFromSimpleValues({
      values,
      originalBookings: editingTransactionData.bookings,
      allAccountOptions,
      currentAccount: currentAccountForSimpleTransaction,
    });

    await actions.updateTransaction({
      data: transactionEditInput(
        args.accountBookId,
        editingTransactionData,
        payload,
      ),
    });

    workflow.close();
    args.pendingScrollRef.current = editingTransactionData.id;
    args.invalidate();
  };

  const handleSwitchToSplit = (draft: SimpleTransactionDraftValues) =>
    workflow.switchEditToSplit(draft, {
      allAccountOptions,
      currentAccount: currentAccountForSimpleTransaction,
    });

  const handleCopyClick = (transactionId: string) =>
    loadTransaction("copy", transactionId);

  const { hasCompleteBookingUnit, rebookTargetAccountOptions } =
    useLedgerRebookFlow({
      rebooking: workflow.rebooking,
      currentAccountId: account.id,
      accounts,
      accountOptions,
    });

  const isEquity = account.type === AccountType.EQUITY;
  const isIncome =
    account.type === AccountType.EQUITY &&
    account.equityAccountSubtype === EquityAccountSubtype.INCOME;
  const isExpense =
    account.type === AccountType.EQUITY &&
    account.equityAccountSubtype === EquityAccountSubtype.EXPENSE;
  const isOpeningBalances =
    account.type === AccountType.EQUITY &&
    account.equityAccountSubtype === EquityAccountSubtype.OPENING_BALANCES;

  const rows = loaderData.rows;

  const columnDefs = useLedgerColumnDefs({
    accountBookId: args.accountBookId,
    hasPeriodFilter: args.hasPeriodFilter,
    selectedPeriodValue: args.selectedPeriodValue,
    referenceCurrency: loaderData.referenceCurrency,
    isEquity,
    isOpeningBalances,
    isIncome,
    isExpense,
    onEditClick: handleEditClick,
    onRebookClick: workflow.openRebook,
    onCopyClick: handleCopyClick,
    onDeleteClick: workflow.openDelete,
  });

  const unitLabel = getUnitLabel(account);
  const statementImportDisabledReason =
    getStatementImportDisabledReason(account);
  const accountBookStartDate = new Date(loaderData.periodBounds.minBookingDate);

  return {
    onRefreshConstraints,
    ...accountActions,
    bulkActions,
    account,
    accountGroups,
    existingNodes,
    rows,
    columnDefs,
    currentAccountLabel,
    unitLabel,
    accountBookStartDate,
    simpleTransactionDisabledReason,
    ...workflow.viewProps,
    hasCompleteBookingUnit,
    unitUsage,
    accountOptions,
    editAccountOptions,
    simpleCounterAccountOptions,
    editSimpleCounterAccountOptions,
    rebookTargetAccountOptions,
    statementImportDisabledReason,
    onAddTransactionClick: () =>
      workflow.openCreate(simpleTransactionDisabledReason === null),
    onSwitchCreateToSplit: handleSwitchCreateToSplit,
    onSubmitCreateSimpleTransaction: actions.handleCreateSimpleTransaction,
    onOpenImportPage: args.onOpenImportPage,
    onSubmitCreateTransaction: actions.handleCreateTransaction,
    onSwitchToSplit: handleSwitchToSplit,
    onSubmitUpdateSimpleTransaction: handleUpdateSimpleTransaction,
    onSubmitUpdateTransaction: actions.handleUpdateTransaction,
    onSubmitRebookBooking: actions.handleRebookBooking,
    onConfirmDeleteTransaction: actions.handleDeleteTransaction,
  };
}

function useLedgerBulkActions(
  args: Pick<
    LedgerPageControllerArgs,
    "accountBookId" | "selectedPeriodValue" | "invalidate" | "loaderData"
  > & {
    accountOptions: LedgerPageViewProps["accountOptions"];
    onRefreshConstraints: () => Promise<void>;
    dismissTransaction: () => void;
  },
) {
  const {
    loaderData,
    accountOptions,
    onRefreshConstraints,
    dismissTransaction,
  } = args;
  const { account } = loaderData;
  const bulkActions = useBulkTransactionActions({
    scopeKey: `${args.accountBookId}:${account.id}:${args.selectedPeriodValue ?? ""}`,
    rows: loaderData.rows,
    invalidate: args.invalidate,
    onRefreshConstraints,
    deleteTransactions: (transactionIds) =>
      deleteTransactions({
        data: { accountBookId: args.accountBookId, transactionIds },
      }),
    rebook: {
      submit: (bookingIds, targetAccountId) =>
        rebookBookings({
          data: {
            accountBookId: args.accountBookId,
            bookingIds,
            targetAccountId,
          },
        }),
      currentAccountId: account.id,
      accountOptions,
      getBooking: (row) => row,
    },
  });

  return {
    ...bulkActions,
    onDelete: () => {
      dismissTransaction();
      bulkActions.onDelete();
    },
    onRebook: () => {
      dismissTransaction();
      bulkActions.onRebook?.();
    },
  };
}
