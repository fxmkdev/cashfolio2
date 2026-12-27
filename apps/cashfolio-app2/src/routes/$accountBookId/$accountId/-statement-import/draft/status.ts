import { validateGainLossSimpleTransactionInvariant } from "@/shared/transactions/gain-loss-transaction-invariant";
import { RESOURCE_LIMITS } from "@/shared/resources/resource-limits";
import { isBookingAmount } from "@/shared/transactions/booking-amount";
import { toMoney } from "@/shared/money";
import {
  getBookingUnitIssue,
  hasBookingAccountMismatch,
  hasBookingImbalance,
} from "@/shared/transactions/booking-validation";
import type { AccountOption } from "@/shared/accounts/account-options";
import {
  isExpenseAccount,
  isIncomeAccount,
  isOpeningBalancesAccount,
} from "@/shared/accounts/account-utils";
import {
  formatUtcDateForLocale,
  isBeforeDate,
  parseUtcDayDate,
  startOfUtcDay,
} from "@/shared/date";
import type { TFunction } from "i18next";
import type {
  StatementImportDraft,
  StatementImportDraftStatus,
} from "../types";

type DraftStatusInput = {
  draft: StatementImportDraft;
  t: TFunction<"statement">;
  locale: string;
  accounts: AccountOption[];
  accountBookStartDate: Date;
};

export function getStatementImportDraftStatus(
  args: DraftStatusInput,
): StatementImportDraftStatus {
  const { t } = args;
  if (args.draft.ignored) {
    return {
      kind: "ignored",
      label: args.draft.matchedExistingBooking ? t("matched") : t("ignored"),
      color: "gray",
      message: args.draft.matchedExistingBooking
        ? t("matchedHint")
        : t("ignoredHint"),
    };
  }

  const bookings = args.draft.transaction.bookings;
  const accountBookStartDay = startOfUtcDay(args.accountBookStartDate);

  if (
    !bookings.some(
      (booking) => booking.accountId === args.draft.currentAccountId,
    )
  ) {
    return error(t("ledgerRequired"), t);
  }

  if (bookings.length < 2) return error(t("transactions:minimum"), t);
  if (bookings.length > RESOURCE_LIMITS.bookingsPerTransaction)
    return error(
      t("transactions:bookingLimit", {
        max: RESOURCE_LIMITS.bookingsPerTransaction.toLocaleString(args.locale),
      }),
      t,
    );

  const bookingAccounts: AccountOption[] = [];
  for (const [index, booking] of bookings.entries()) {
    if (!booking.accountId) return needsEdit(t("counter"), t);
    const account = args.accounts.find(
      (candidate) => candidate.value === booking.accountId,
    );
    if (!account) return error(t("missing", { index: index + 1 }), t);
    bookingAccounts.push(account);
    const issue = bookingIssue(
      booking,
      account,
      index + 1,
      accountBookStartDay,
      args,
    );
    if (issue) return issue;
  }

  if (validateGainLossSimpleTransactionInvariant(bookingAccounts))
    return error(t("mutation:gainLossPair"), t);
  if (hasBookingImbalance(bookings)) return error(t("sum"), t);

  return {
    kind: "ready",
    label: t("ready"),
    color: "green",
    message: null,
  };
}

function bookingIssue(
  booking: StatementImportDraft["transaction"]["bookings"][number],
  account: AccountOption,
  index: number,
  accountBookStartDay: Date,
  { t, locale }: DraftStatusInput,
): StatementImportDraftStatus | null {
  if (isOpeningBalancesAccount(account)) {
    return error(t("mutation:opening"), t);
  }
  if (!isBookingAmount(booking.value))
    return error(t("transactions:invalidAmount"), t);
  const amount = toMoney(booking.value);
  if (isIncomeAccount(account) && amount.gt(0)) {
    return error(t("mutation:incomeDebit"), t);
  }
  if (isExpenseAccount(account) && amount.lt(0)) {
    return error(t("mutation:expenseCredit"), t);
  }

  const bookingDate = parseUtcDayDate(booking.date);
  if (!bookingDate) {
    return error(t("invalidDate", { index }), t);
  }
  const bookingDay = startOfUtcDay(bookingDate);
  if (isBeforeDate(bookingDay, accountBookStartDay)) {
    return error(
      t("tooEarly", {
        index,
        date: formatUtcDateForLocale(accountBookStartDay, locale),
      }),
      t,
    );
  }

  switch (getBookingUnitIssue(booking)) {
    case "requiredUnit":
      return error(t("unit", { index }), t);
    case "currencyRequired":
      return error(t("currency", { index }), t);
    case "cryptoRequired":
      return error(t("crypto", { index }), t);
    case "securityRequired":
      return error(t("security", { index }), t);
  }
  if (hasBookingAccountMismatch(booking, account))
    return error(
      t("transactions:bookingIssue", {
        number: index,
        message: t("transactions:accountMismatch"),
      }),
      t,
    );
  if (amount.isZero()) {
    return error(t("zero", { index }), t);
  }
  return null;
}

function needsEdit(
  message: string,
  t: TFunction<"statement">,
): StatementImportDraftStatus {
  return {
    kind: "needs-edit",
    label: t("needsEdit"),
    color: "yellow",
    message,
  };
}

function error(
  message: string,
  t: TFunction<"statement">,
): StatementImportDraftStatus {
  return {
    kind: "error",
    label: t("error"),
    color: "red",
    message,
  };
}
