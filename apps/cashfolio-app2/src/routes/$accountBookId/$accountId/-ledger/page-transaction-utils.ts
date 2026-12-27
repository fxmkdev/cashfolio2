import type {
  TransactionMutationValues,
  SimpleTransactionValues,
  TransactionBookingInput,
} from "@/shared/transactions/transaction-input";
import type { SimpleTransactionEditInitialValues } from "./page-data";
import { bookingSides } from "@/shared/transactions/booking-amount";
import { AccountType } from "@/.prisma-client/enums";
import type { AccountOption } from "@/shared/accounts/account-options";
import type { SimpleTransactionDraftValues } from "@/components/transactions/simple-transaction-modal";
import {
  getBookingUnitFields,
  type BookingUnitFieldsSource,
  type BookingUnitFields,
} from "@/shared/transactions/booking-unit-fields";
import {
  normalizeDateInputValueToUtcDay,
  parseUtcDayDate,
} from "@/shared/date";
import type { SplitModalInitialValues } from "./page-view.types";

export function createCopySimpleTransactionInitialValues(
  initialValues: SimpleTransactionEditInitialValues,
): SimpleTransactionEditInitialValues {
  return { ...initialValues };
}

export type OriginalBookingUnits = readonly (BookingUnitFields & {
  account: string;
})[];

export function buildSimpleTransactionValues(args: {
  values: SimpleTransactionValues;
  currentAccount: { id: string } & BookingUnitFieldsSource;
  counterAccount: AccountOption;
  originalBookings?: OriginalBookingUnits;
}): TransactionMutationValues {
  // Account defaults can refresh while a simple edit is open. Keep each
  // unchanged booking’s pricing currency, including on the equity side.
  const original = (id: string) =>
    args.originalBookings?.find((booking) => booking.account === id);
  const currentUnitFields = getBookingUnitFields(
    original(args.currentAccount.id) ?? args.currentAccount,
    "current account",
  );
  const counterUnitFields = getBookingUnitFields(
    original(args.counterAccount.value) ??
      (args.counterAccount.type === AccountType.EQUITY
        ? currentUnitFields
        : args.counterAccount),
    "counter account",
  );

  const { amount, direction } = args.values;
  const negative = amount ? `-${amount}` : "";

  return {
    description: args.values.description,
    bookings: [
      {
        date: args.values.date,
        accountId: args.currentAccount.id,
        description: "",
        ...currentUnitFields,
        value: direction === "DEBIT" ? amount : negative,
      },
      {
        date: args.values.date,
        accountId: args.values.counterAccountId,
        description: "",
        ...counterUnitFields,
        value: direction === "DEBIT" ? negative : amount,
      },
    ],
  };
}

export function normalizeSimpleDraft(args: {
  draft: SimpleTransactionDraftValues;
  fallback: SimpleTransactionEditInitialValues;
}): SimpleTransactionValues {
  const date =
    normalizeDateInputValueToUtcDay(args.draft.date) ??
    parseUtcDayDate(args.fallback.date) ??
    normalizeDateInputValueToUtcDay(args.fallback.date);

  return {
    date: date?.toISOString() ?? args.fallback.date.toISOString(),
    description: args.draft.description,
    counterAccountId:
      args.draft.counterAccountId || args.fallback.counterAccountId,
    amount: args.draft.amount ?? args.fallback.amount,
    direction: args.draft.direction ?? args.fallback.direction,
  };
}

export function toEditTransactionData(
  id: string,
  description: string,
  bookings: TransactionBookingInput[],
): {
  id: string;
  description: string;
  bookings: {
    date: string;
    account: string;
    description: string;
    unit: TransactionBookingInput["unit"];
    currency: string | undefined;
    cryptocurrency: string | undefined;
    symbol: string | undefined;
    tradeCurrency: string | undefined;
    debit: string | undefined;
    credit: string | undefined;
  }[];
} {
  return {
    id,
    description,
    bookings: bookings.map((booking) => ({
      date: booking.date,
      account: booking.accountId,
      description: booking.description,
      unit: booking.unit,
      currency: booking.currency ?? undefined,
      cryptocurrency: booking.cryptocurrency ?? undefined,
      symbol: booking.symbol ?? undefined,
      tradeCurrency: booking.tradeCurrency ?? undefined,
      ...bookingSides(booking.value),
    })),
  };
}

export function toCreateSplitInitialValues(
  description: string,
  bookings: TransactionBookingInput[],
): SplitModalInitialValues {
  return {
    description,
    bookings: bookings.map((booking) => ({
      date: booking.date,
      account: booking.accountId,
      description: booking.description,
      unit: booking.unit,
      currency: booking.currency,
      cryptocurrency: booking.cryptocurrency,
      symbol: booking.symbol,
      tradeCurrency: booking.tradeCurrency,
      ...bookingSides(booking.value),
    })),
  };
}
