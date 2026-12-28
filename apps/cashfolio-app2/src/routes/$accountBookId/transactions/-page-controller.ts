import { createLatestTransactionRequest } from "@/shared/transactions/latest-transaction-request";
import { transactionEditInput } from "@/shared/transactions/transaction-edit";
import { useBookNames, useRefreshedBookData } from "@/book-names-context";
import type { TransactionMutationValues } from "@/shared/transactions/transaction-input";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import { useBulkTransactionActions } from "@/hooks/use-bulk-transaction-actions";
import { useCallback, useState, useMemo, useEffect } from "react";
import {
  createTransaction,
  deleteTransaction,
  deleteTransactions,
  getTransaction,
  rebookBooking,
  updateTransaction,
} from "@/server/transactions";
import { createCopyTransactionInitialValues } from "@/components/transaction-editor/edit-transaction-modal-values";
import {
  getBookingPeriodValue,
  getLatestBookingDate,
} from "@/shared/transactions/transaction-period";
import { useTransactionsAccountOptions } from "./-account-options";
import { useTransactionsColumnDefs } from "./-page-columns";
import { loadTransactionsPageData } from "./-page-loader";
import type { TransactionsPageViewProps, RebookingState } from "./-page-view";

type TransactionsPageLoaderData = Awaited<
  ReturnType<typeof loadTransactionsPageData>
>;

export function useTransactionsPageController(args: {
  loaderData: TransactionsPageLoaderData;
  accountBookId: string;
  selectedPeriodValue?: string;
  setPeriodFilter: (nextPeriodValue: string | undefined) => void;
  pendingScrollRef: { current: string | undefined };
  invalidate: () => void;
}): Omit<
  TransactionsPageViewProps,
  "accountBookId" | "resolveScrollTarget" | "navigationTransactionId"
> {
  const { data: source, refresh: onRefreshConstraints } = useRefreshedBookData(
    args.loaderData,
    () =>
      loadTransactionsPageData({
        accountBookId: args.accountBookId,
        period: args.selectedPeriodValue,
      }),
  );
  const names = useBookNames();
  const loaderData = useMemo(
    () => ({
      ...source,
      accounts: source.accounts.map(names.accountWithPath),
      rows: source.rows.map((row) => ({
        ...row,
        debitAccounts: row.debitAccounts.map(names.accountLabel),
        creditAccounts: row.creditAccounts.map(names.accountLabel),
        bookings: row.bookings.map((booking) => ({
          ...booking,
          account: names.accountLabel(booking.account),
        })),
      })),
    }),
    [source, names],
  );
  const { t } = useTranslation("transactions");
  const [editModalOpened, setEditModalOpened] = useState(false);
  const [createModalOpened, setCreateModalOpened] = useState(false);
  const [isEditSubmitting, setIsEditSubmitting] = useState(false);
  const [isCreateSubmitting, setIsCreateSubmitting] = useState(false);
  const [editingTransactionData, setEditingTransactionData] = useState<
    Awaited<ReturnType<typeof getTransaction>> | undefined
  >();
  const [createTransactionInitialValues, setCreateTransactionInitialValues] =
    useState<TransactionsPageViewProps["createTransactionInitialValues"]>();
  const [deletingTransaction, setDeletingTransaction] = useState<
    { id: string; description: string } | undefined
  >();
  const [rebooking, setRebooking] = useState<RebookingState | undefined>();
  const [rebookModalOpened, setRebookModalOpened] = useState(false);
  const [isRebookSubmitting, setIsRebookSubmitting] = useState(false);

  const {
    activeAccountOptions,
    editAccountOptions,
    hasCompleteBookingUnit,
    rebookTargetAccountOptions,
  } = useTransactionsAccountOptions({
    accounts: loaderData.accounts,
    editingTransactionData:
      editingTransactionData ?? createTransactionInitialValues,
    rebooking,
  });

  // A late response must never swap the version beneath a mounted form.
  const [latest] = useState(createLatestTransactionRequest);
  useEffect(
    () => latest.cancel,
    [latest, args.accountBookId, args.selectedPeriodValue],
  );
  const loadTransaction = useCallback(
    (
      transactionId: string,
      accept: (data: Awaited<ReturnType<typeof getTransaction>>) => void,
    ) =>
      latest
        .load(
          () =>
            getTransaction({
              data: { transactionId, accountBookId: args.accountBookId },
            }),
          accept,
        )
        .catch(() => {
          notifications.show({ color: "red", message: t("loadFailure") });
        }),
    [args.accountBookId, latest, t],
  );

  const handleEditClick = useCallback(
    (transactionId: string) =>
      loadTransaction(transactionId, (data) => {
        setEditingTransactionData(data);
        setEditModalOpened(true);
      }),
    [loadTransaction],
  );

  const handleCreateTransaction = async (values: TransactionMutationValues) => {
    const transaction = await createTransaction({
      data: { accountBookId: args.accountBookId, ...values },
    });

    setCreateModalOpened(false);
    setCreateTransactionInitialValues(undefined);
    args.pendingScrollRef.current = transaction.id;
    reloadTransactionPeriod(values);
  };

  const handleUpdateTransaction = async (values: TransactionMutationValues) => {
    if (!editingTransactionData) return;

    await updateTransaction({
      data: transactionEditInput(
        args.accountBookId,
        editingTransactionData,
        values,
      ),
    });

    setEditModalOpened(false);
    args.pendingScrollRef.current = editingTransactionData.id;
    reloadTransactionPeriod(values);
  };

  function reloadTransactionPeriod(values: TransactionMutationValues) {
    const latestBookingDate = getLatestBookingDate(values.bookings);
    const nextPeriodValue = latestBookingDate
      ? getBookingPeriodValue({
          date: latestBookingDate,
          currentPeriodValue: args.selectedPeriodValue,
        })
      : args.selectedPeriodValue;

    if (nextPeriodValue && nextPeriodValue !== args.selectedPeriodValue) {
      args.setPeriodFilter(nextPeriodValue);
      return;
    }

    args.invalidate();
  }

  const handleRebookClick = useCallback((nextRebooking: RebookingState) => {
    setRebooking(nextRebooking);
    setRebookModalOpened(true);
  }, []);

  const handleCopyClick = useCallback(
    (transactionId: string) =>
      loadTransaction(transactionId, (data) => {
        setCreateTransactionInitialValues(
          createCopyTransactionInitialValues(data),
        );
        setCreateModalOpened(true);
      }),
    [loadTransaction],
  );

  const handleRebookBooking = async (values: { targetAccountId: string }) => {
    if (!rebooking) return;

    await rebookBooking({
      data: {
        accountBookId: args.accountBookId,
        bookingId: rebooking.bookingId,
        targetAccountId: values.targetAccountId,
      },
    });

    setRebookModalOpened(false);
    args.pendingScrollRef.current = rebooking.transactionId;
    args.invalidate();
  };

  const handleDeleteClick = useCallback(
    (transactionId: string, description: string) => {
      setDeletingTransaction({ id: transactionId, description });
    },
    [],
  );

  const handleDeleteTransaction = async () => {
    if (!deletingTransaction) return;

    await deleteTransaction({
      data: {
        accountBookId: args.accountBookId,
        transactionId: deletingTransaction.id,
      },
    });

    setDeletingTransaction(undefined);
    args.invalidate();
  };

  const { columnDefs, detailColumnDefs } = useTransactionsColumnDefs({
    accountBookId: args.accountBookId,
    selectedPeriodValue: args.selectedPeriodValue,
    referenceCurrency: loaderData.referenceCurrency,
    onRebookClick: handleRebookClick,
  });

  const bulkActions = useBulkTransactionActions({
    scopeKey: `${args.accountBookId}:${args.selectedPeriodValue ?? ""}`,
    deleteTransactions: (transactionIds) =>
      deleteTransactions({
        data: { accountBookId: args.accountBookId, transactionIds },
      }),
    rows: loaderData.rows,
    invalidate: args.invalidate,
    onRefreshConstraints,
  });

  return {
    onEditClick: handleEditClick,
    onCopyClick: handleCopyClick,
    onDeleteClick: handleDeleteClick,
    scopeKey: `${args.accountBookId}:${args.selectedPeriodValue ?? ""}`,
    onRefreshConstraints,
    rows: loaderData.rows,
    bulkActions,
    columnDefs,
    detailColumnDefs,
    accountBookStartDate: new Date(loaderData.periodBounds.minBookingDate),
    createModalOpened,
    editModalOpened,
    isCreateSubmitting,
    isEditSubmitting,
    isRebookSubmitting,
    createTransactionInitialValues,
    editingTransactionData,
    deletingTransaction,
    rebooking,
    rebookModalOpened,
    hasCompleteBookingUnit,
    accountOptions: createTransactionInitialValues
      ? editAccountOptions
      : activeAccountOptions,
    editAccountOptions,
    rebookTargetAccountOptions,
    onAddTransactionClick: () => {
      latest.cancel();
      setCreateTransactionInitialValues(undefined);
      setCreateModalOpened(true);
    },
    onCloseCreateModal: () => {
      setCreateModalOpened(false);
      setCreateTransactionInitialValues(undefined);
    },
    onCreateSubmittingChange: setIsCreateSubmitting,
    onSubmitCreateTransaction: handleCreateTransaction,
    onCloseEditModal: () => setEditModalOpened(false),
    onEditSubmittingChange: setIsEditSubmitting,
    onEditModalExitTransitionEnd: () => {
      setEditingTransactionData(undefined);
    },
    onSubmitUpdateTransaction: handleUpdateTransaction,
    onCloseRebookModal: () => setRebookModalOpened(false),
    onRebookSubmittingChange: setIsRebookSubmitting,
    onRebookModalExitTransitionEnd: () => {
      setRebooking(undefined);
    },
    onSubmitRebookBooking: handleRebookBooking,
    onCloseDeleteModal: () => setDeletingTransaction(undefined),
    onConfirmDeleteTransaction: handleDeleteTransaction,
  };
}
