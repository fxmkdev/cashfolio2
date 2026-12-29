import type { BookingUnitFields } from "./booking-unit-fields";

export type TransactionBookingInput<Amount = string> = BookingUnitFields & {
  date: string;
  accountId: string;
  description: string;
  value: Amount;
};

export type TransactionMutationValues<Amount = string> = {
  description: string;
  bookings: TransactionBookingInput<Amount>[];
};

export type SimpleTransactionValues = {
  date: string;
  description: string;
  counterAccountId: string;
  amount: string;
  direction: "DEBIT" | "CREDIT";
};

export type RebookTarget = {
  targetAccountId: string;
  allowArchivedTarget?: boolean;
};
