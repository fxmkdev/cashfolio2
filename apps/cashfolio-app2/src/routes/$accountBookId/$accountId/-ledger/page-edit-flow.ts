import type { SimpleTransactionValues } from "@/shared/transactions/transaction-input";
import type { SimpleTransactionEditInitialValues } from "./page-data";
import type { AccountOption } from "@/shared/accounts/account-options";
import type { SimpleTransactionDraftValues } from "@/components/transactions/simple-transaction-modal";
import {
  getBookingUnitFields,
  type BookingUnitFieldsSource,
} from "@/shared/transactions/booking-unit-fields";
import {
  buildSimpleTransactionValues,
  type OriginalBookingUnits,
  normalizeSimpleDraft,
  toCreateSplitInitialValues,
  toEditTransactionData,
} from "./page-transaction-utils";
import type { SplitModalInitialValues } from "./page-view.types";

type CurrentAccountForSimpleTransaction = BookingUnitFieldsSource & {
  id: string;
};

function resolveCounterAccount(
  allAccountOptions: AccountOption[],
  counterAccountId: string,
): AccountOption {
  const counterAccount = allAccountOptions.find(
    (option) => option.value === counterAccountId,
  );
  if (!counterAccount) {
    throw new Error("Counter account was not found.");
  }
  return counterAccount;
}

export function createSplitInitialValuesFromSimpleDraft(args: {
  draft: SimpleTransactionDraftValues;
  fallback: SimpleTransactionEditInitialValues;
  allAccountOptions: AccountOption[];
  currentAccount: CurrentAccountForSimpleTransaction;
}): SplitModalInitialValues {
  if (!args.draft.counterAccountId) {
    const values = normalizeSimpleDraft(args);
    const debit = values.direction === "DEBIT";
    const amount = values.amount || undefined;

    return {
      description: values.description,
      bookings: [
        {
          date: values.date,
          account: args.currentAccount.id,
          description: "",
          ...getBookingUnitFields(args.currentAccount, "current account"),
          debit: debit ? amount : undefined,
          credit: debit ? undefined : amount,
        },
        {
          date: values.date,
          account: "",
          description: "",
          debit: debit ? undefined : amount,
          credit: debit ? amount : undefined,
        },
      ],
    };
  }

  const payload = createUpdateTransactionPayloadFromSimpleValues({
    ...args,
    values: normalizeSimpleDraft(args),
  });
  return toCreateSplitInitialValues(payload.description, payload.bookings);
}

export function createEditTransactionPatchFromSimpleDraft(args: {
  draft: SimpleTransactionDraftValues;
  fallback: SimpleTransactionEditInitialValues;
  allAccountOptions: AccountOption[];
  currentAccount: CurrentAccountForSimpleTransaction;
  transactionId: string;
  originalBookings: OriginalBookingUnits;
}) {
  const payload = createUpdateTransactionPayloadFromSimpleValues({
    ...args,
    values: normalizeSimpleDraft(args),
  });
  return toEditTransactionData(
    args.transactionId,
    payload.description,
    payload.bookings,
  );
}

export function createUpdateTransactionPayloadFromSimpleValues(args: {
  values: SimpleTransactionValues;
  originalBookings?: OriginalBookingUnits;
  allAccountOptions: AccountOption[];
  currentAccount: CurrentAccountForSimpleTransaction;
}) {
  const counterAccount = resolveCounterAccount(
    args.allAccountOptions,
    args.values.counterAccountId,
  );

  return buildSimpleTransactionValues({
    values: args.values,
    originalBookings: args.originalBookings,
    currentAccount: args.currentAccount,
    counterAccount,
  });
}
