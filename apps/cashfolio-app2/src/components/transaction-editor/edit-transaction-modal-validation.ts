import type { TFunction } from "i18next";
import { RESOURCE_LIMITS } from "../../shared/resources/resource-limits";
import type { Unit } from "../../.prisma-client/enums";
import {
  getBookingUnitIssue,
  hasBookingAccountMismatch,
  hasSingleBookingUnit,
} from "../../shared/transactions/booking-validation";
import {
  isExpenseAccount,
  isIncomeAccount,
  isOpeningBalancesAccount,
} from "../../shared/accounts/account-utils";
import {
  isPositiveBookingAmount,
  signedBookingAmount,
  sumBookingAmounts,
} from "@/shared/transactions/booking-amount";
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

type BookingValidationArgs = {
  t: TFunction<"transactions">;
  locale: string;
  bookings: BookingValues[];
  accounts: AccountOption[];
  thousandSeparator: string | undefined;
  decimalSeparator: string | undefined;
  thousandsGroupStyle?: ReturnType<
    typeof getNumberFormatSymbols
  >["thousandsGroupStyle"];
};

function validateBookingAccounts(args: BookingValidationArgs): string | null {
  const { t, bookings, accounts } = args;
  const bookingAccounts: AccountOption[] = [];

  if (bookings.length > RESOURCE_LIMITS.bookingsPerTransaction)
    return transactionLimitMessage("bookingsPerTransaction", t, args.locale);
  for (const [index, booking] of bookings.entries()) {
    if ((booking.description?.length ?? 0) > RESOURCE_LIMITS.description)
      return transactionLimitMessage("description", t, args.locale);
    if (!booking.account) continue;

    const account = accounts.find(
      (candidate) => candidate.value === booking.account,
    );
    if (!account) return t("missing");
    bookingAccounts.push(account);
    const issue =
      getBookingUnitIssue(booking) ??
      (hasBookingAccountMismatch(booking, account) ? "accountMismatch" : null);
    if (issue)
      return t("bookingIssue", { number: index + 1, message: t(issue) });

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

  if (bookingAccounts.length === bookings.length) {
    if (bookings.length < 2) return t("minimum");
    const gainLossInvariantError =
      validateGainLossSimpleTransactionInvariant(bookingAccounts);
    if (gainLossInvariantError) {
      return t("mutation:gainLossPair");
    }
  }

  return null;
}

export function validateEditTransactionBookingsRoot(
  args: BookingValidationArgs,
): string | null {
  const issue = validateBookingAccounts(args);
  if (issue) return issue;
  const { t, bookings, thousandSeparator, decimalSeparator } = args;
  const incomplete = bookings.some((booking) => !booking.account);
  const values: string[] = [];
  for (const booking of bookings) {
    if (incomplete && booking.debit == null && booking.credit == null) continue;
    const amount = signedBookingAmount(booking);
    if (amount == null) return t("invalidAmount");
    values.push(amount);
  }
  const bookingsWithUnits = bookings.filter(
    (booking): booking is BookingValues & { unit: Unit } =>
      booking.unit != null,
  );
  if (!hasSingleBookingUnit(bookingsWithUnits)) return null;

  const difference = sumBookingAmounts(values);
  return !difference.isZero()
    ? t("imbalance", {
        difference: numericFormatter(difference.toFixed(), {
          thousandSeparator,
          decimalSeparator,
          thousandsGroupStyle: args.thousandsGroupStyle,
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
  const format = getNumberFormatSymbols(args.locale);
  const validateDate = (value: Date | string | null | undefined) =>
    validateEditTransactionDate({ ...args, value });
  const validateAmount = (value: string | undefined) => {
    if (value == null || isPositiveBookingAmount(value)) return null;
    return value === "0" ? t("nonZero") : t("invalidAmount");
  };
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
          ...format,
        }),
      date: validateDate,
      account: (value) =>
        !value
          ? t("accountRequired")
          : args.accounts.some((account) => account.value === value)
            ? null
            : t("common:missingAccount"),
      unit: isNotEmpty(t("unitRequired")),
      debit: validateAmount,
      credit: validateAmount,
    },
  };
}
