import type {
  RebookTarget,
  TransactionMutationValues,
  SimpleTransactionValues,
} from "@/shared/transactions/transaction-input";

export type CreateTransactionInput<Amount = string> =
  TransactionMutationValues<Amount> & {
    accountBookId: string;
  };

export type CreateTransactionsInput = {
  accountBookId: string;
  transactions: TransactionMutationValues[];
};

export type CreateSimpleTransactionInput = SimpleTransactionValues & {
  accountBookId: string;
  accountId: string;
};

export type RebookBookingInput = RebookTarget & {
  accountBookId: string;
  bookingId: string;
};

export type RebookBookingsInput = RebookTarget & {
  accountBookId: string;
  bookingIds: string[];
};

export type DeleteTransactionsInput = {
  accountBookId: string;
  transactionIds: string[];
};
