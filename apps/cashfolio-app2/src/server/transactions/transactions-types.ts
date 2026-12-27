import type {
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

export type RebookBookingInput = {
  accountBookId: string;
  bookingId: string;
  targetAccountId: string;
};

export type RebookBookingsInput = {
  accountBookId: string;
  bookingIds: string[];
  targetAccountId: string;
};

export type DeleteTransactionsInput = {
  accountBookId: string;
  transactionIds: string[];
};
