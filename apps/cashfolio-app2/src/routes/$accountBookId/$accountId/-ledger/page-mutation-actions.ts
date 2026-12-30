import {
  transactionEditInput,
  type TransactionEdit,
} from "@/shared/transactions/transaction-edit";
import type {
  RebookTarget,
  TransactionMutationValues,
  SimpleTransactionValues,
} from "@/shared/transactions/transaction-input";
import {
  createSimpleTransaction,
  createTransaction,
  deleteTransaction,
  getTransaction,
  rebookBooking,
  updateTransaction,
} from "@/server/transactions";
import {
  type BookingPeriodBounds,
  getBookingPeriodValue,
  getLatestBookingDate,
} from "@/shared/transactions/transaction-period";
import { createUpdateTransactionPayloadFromSimpleValues } from "./page-edit-flow";
import type { RebookingState } from "./page-view.types";

export type LedgerTransactionApi = {
  createSimpleTransaction: typeof createSimpleTransaction;
  createTransaction: typeof createTransaction;
  updateTransaction: typeof updateTransaction;
  deleteTransaction: typeof deleteTransaction;
  getTransaction: typeof getTransaction;
  rebookBooking: typeof rebookBooking;
};

export type LedgerMutationState = {
  editingTransactionData?: TransactionEdit;
  deletingTransaction?: { id: string; description: string };
  rebooking?: RebookingState;
  close: () => void;
};

const defaultTransactionApi: LedgerTransactionApi = {
  createSimpleTransaction,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  getTransaction,
  rebookBooking,
};

export function createLedgerMutationActions(args: {
  accountBookId: string;
  accountId: string;
  selectedPeriodValue?: string;
  periodBounds?: BookingPeriodBounds;
  setPeriodFilter: (nextPeriodValue: string | undefined) => void;
  invalidate: () => void;
  state: LedgerMutationState;
  pendingScrollRef: { current: string | undefined };
  api?: LedgerTransactionApi;
}) {
  const api = args.api ?? defaultTransactionApi;

  async function handleUpdateTransaction(values: TransactionMutationValues) {
    const original = args.state.editingTransactionData;
    if (!original) return;

    await api.updateTransaction({
      data: transactionEditInput(args.accountBookId, original, values),
    });
    args.state.close();
    args.pendingScrollRef.current = original.id;
    reloadTransactionPeriod(args, values);
  }

  return {
    async handleCreateTransaction(values: TransactionMutationValues) {
      const transaction = await api.createTransaction({
        data: { accountBookId: args.accountBookId, ...values },
      });
      args.state.close();
      args.pendingScrollRef.current = transaction.id;
      reloadTransactionPeriod(args, values);
    },

    async handleCreateSimpleTransaction(values: SimpleTransactionValues) {
      const transaction = await api.createSimpleTransaction({
        data: {
          accountBookId: args.accountBookId,
          accountId: args.accountId,
          ...values,
        },
      });
      args.state.close();
      args.pendingScrollRef.current = transaction.id;
      reloadSimpleTransactionPeriod(args, values);
    },

    handleUpdateTransaction,
    async handleUpdateSimpleTransaction(
      input: Parameters<
        typeof createUpdateTransactionPayloadFromSimpleValues
      >[0],
    ) {
      if (!args.state.editingTransactionData) return;
      await handleUpdateTransaction(
        createUpdateTransactionPayloadFromSimpleValues(input),
      );
    },

    async handleDeleteTransaction() {
      const deletingTransaction = args.state.deletingTransaction;
      if (!deletingTransaction) return;

      await api.deleteTransaction({
        data: {
          transactionId: deletingTransaction.id,
          accountBookId: args.accountBookId,
        },
      });
      args.state.close();
      args.invalidate();
    },

    async handleRebookBooking(values: RebookTarget) {
      const rebooking = args.state.rebooking;
      if (!rebooking) return;

      await api.rebookBooking({
        data: {
          accountBookId: args.accountBookId,
          bookingId: rebooking.bookingId,
          ...values,
        },
      });

      args.state.close();
      args.pendingScrollRef.current = rebooking.transactionId;
      args.invalidate();
    },

    getTransaction: api.getTransaction,
  };
}

type ReloadPeriodOptions = Pick<
  Parameters<typeof createLedgerMutationActions>[0],
  "selectedPeriodValue" | "periodBounds" | "setPeriodFilter" | "invalidate"
>;

function reloadTransactionPeriod(
  args: ReloadPeriodOptions,
  values: TransactionMutationValues,
) {
  const latestBookingDate = getLatestBookingDate(values.bookings);
  reloadDatePeriod(args, latestBookingDate);
}

function reloadSimpleTransactionPeriod(
  args: ReloadPeriodOptions,
  values: SimpleTransactionValues,
) {
  reloadDatePeriod(args, new Date(values.date));
}

function reloadDatePeriod(args: ReloadPeriodOptions, date: Date | null) {
  if (!args.selectedPeriodValue || !date || isNaN(date.getTime())) {
    args.invalidate();
    return;
  }

  const nextPeriodValue = getBookingPeriodValue({
    date,
    currentPeriodValue: args.selectedPeriodValue,
    periodBounds: args.periodBounds,
  });
  if (nextPeriodValue !== args.selectedPeriodValue) {
    args.setPeriodFilter(nextPeriodValue);
    return;
  }

  args.invalidate();
}
