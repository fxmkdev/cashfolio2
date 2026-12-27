import type { TFunction } from "i18next";
import { RESOURCE_LIMITS } from "../../shared/resources/resource-limits";
import { Unit } from "../../.prisma-client/enums";
import {
  getUnitIdentifier,
  isExpenseAccount,
  isIncomeAccount,
  isOpeningBalancesAccount,
} from "../../shared/accounts/account-utils";
import { moneyIsZero, moneySubtract, moneySum } from "../../shared/money";
import { validateGainLossSimpleTransactionInvariant } from "../../shared/transactions/gain-loss-transaction-invariant";
import { transactionLimitMessage } from "../dialogs/transaction-limit-message";
import { numericFormatter } from "react-number-format";
import type { AccountOption } from "@/shared/accounts/account-options";
import type {
  BookingValues,
  TransactionFormValues,
} from "./edit-transaction-modal-types";
import {
  formRootRule,
  isNotEmpty,
  type FormValidateInput,
} from "@mantine/form";
import {
  formatUtcDateForLocale,
  normalizeDateInputValueToUtcDay,
  startOfUtcDay,
} from "@/shared/date";
import { getNumberFormatSymbols } from "../controls/formatted-number-input";

export function validateEditTransactionBookingsRoot(args: {
  t: TFunction<"transactions">;
  locale: string;
  bookings: BookingValues[];
  accounts: AccountOption[];
  thousandSeparator: string | undefined;
  decimalSeparator: string | undefined;
}): string | null {
  const { t, bookings, accounts, thousandSeparator, decimalSeparator } = args;

  if (bookings.length > RESOURCE_LIMITS.bookingsPerTransaction)
    return transactionLimitMessage("bookingsPerTransaction", t, args.locale);
  for (const booking of bookings) {
    if ((booking.description?.length ?? 0) > RESOURCE_LIMITS.description)
      return transactionLimitMessage("description", t, args.locale);
    if (!booking.account) continue;

    const account = accounts.find(
      (candidate) => candidate.value === booking.account,
    );
    if (!account) return t("missing");

    if (isIncomeAccount(account) && booking.debit !== undefined) {
      return t("mutation:incomeDebit");
    }
    if (isExpenseAccount(account) && booking.credit !== undefined) {
      return t("mutation:expenseCredit");
    }
    if (isOpeningBalancesAccount(account)) {
      return t("mutation:opening");
    }
  }

  const bookingAccounts = bookings
    .map((booking) => {
      if (!booking.account) return null;
      return (
        accounts.find((account) => account.value === booking.account) ?? null
      );
    })
    .filter((account): account is AccountOption => account !== null);
  if (bookingAccounts.length === bookings.length) {
    const gainLossInvariantError =
      validateGainLossSimpleTransactionInvariant(bookingAccounts);
    if (gainLossInvariantError) {
      return t("mutation:gainLossPair");
    }
  }

  const unitIdentifiers = new Set(
    bookings
      .filter(
        (booking): booking is BookingValues & { unit: Unit } =>
          booking.unit != null,
      )
      .map((booking) => getUnitIdentifier(booking)),
  );
  if (unitIdentifiers.size !== 1) return null;

  const difference = moneySubtract(
    moneySum(bookings.map((booking) => booking.debit ?? 0)),
    moneySum(bookings.map((booking) => booking.credit ?? 0)),
  );
  return !moneyIsZero(difference)
    ? t("imbalance", {
        difference: numericFormatter(difference.toString(), {
          thousandSeparator,
          decimalSeparator,
        }),
      })
    : null;
}

export function validateEditTransactionDate(args: {
  t: TFunction<"transactions">;
  value: Date | string | null | undefined;
  accountBookStartDay: Date;
  locale: string;
}): string | null {
  const { t } = args;
  const date = normalizeDateInputValueToUtcDay(args.value, args.locale);
  if (!date) return args.value ? t("invalidDate") : t("dateRequired");
  return startOfUtcDay(date) < args.accountBookStartDay
    ? t("mutation:earlyDate", {
        date: formatUtcDateForLocale(args.accountBookStartDay, args.locale),
      })
    : null;
}

export function createEditTransactionValidation(args: {
  t: TFunction<"transactions">;
  accounts: AccountOption[];
  accountBookStartDay: Date;
  locale: string;
}): FormValidateInput<TransactionFormValues> {
  const { t } = args;
  const { thousandSeparator, decimalSeparator } = getNumberFormatSymbols(
    args.locale,
  );
  const validateDate = (value: Date | string | null | undefined) =>
    validateEditTransactionDate({ ...args, value });
  return {
    description: (value) =>
      value && value.length > RESOURCE_LIMITS.description
        ? transactionLimitMessage("description", t, args.locale)
        : null,
    date: validateDate,
    bookings: {
      [formRootRule]: (bookings) =>
        validateEditTransactionBookingsRoot({
          t,
          locale: args.locale,
          bookings,
          accounts: args.accounts,
          thousandSeparator,
          decimalSeparator,
        }),
      date: validateDate,
      account: (value) =>
        !value
          ? t("accountRequired")
          : args.accounts.some((account) => account.value === value)
            ? null
            : t("common:missingAccount"),
      unit: isNotEmpty(t("unitRequired")),
      debit: (value) => (value === 0 ? t("nonZero") : null),
      credit: (value) => (value === 0 ? t("nonZero") : null),
    },
  };
}
