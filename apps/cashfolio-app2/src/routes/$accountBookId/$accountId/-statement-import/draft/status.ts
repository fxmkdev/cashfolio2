import { moneyIsZero, moneySum } from "@/shared/money";
import { Unit } from "@/.prisma-client/enums";
import type { AccountOption } from "@/shared/accounts/account-options";
import {
  getUnitIdentifier,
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

  for (const [index, booking] of bookings.entries()) {
    const issue = bookingIssue(booking, index + 1, accountBookStartDay, args);
    if (issue) return issue;
  }

  const unitIdentifiers = new Set(
    bookings.map((booking) => getUnitIdentifier(booking)),
  );
  if (unitIdentifiers.size === 1) {
    const sum = moneySum(bookings.map((booking) => booking.value));
    if (!moneyIsZero(sum)) {
      return error(t("sum"), t);
    }
  }

  return {
    kind: "ready",
    label: t("ready"),
    color: "green",
    message: null,
  };
}

function bookingIssue(
  booking: StatementImportDraft["transaction"]["bookings"][number],
  index: number,
  accountBookStartDay: Date,
  { accounts, t, locale }: DraftStatusInput,
): StatementImportDraftStatus | null {
  if (!booking.accountId) {
    return needsEdit(t("counter"), t);
  }

  const account = accounts.find(
    (candidate) => candidate.value === booking.accountId,
  );
  if (!account) {
    return error(t("missing", { index }), t);
  }
  if (isOpeningBalancesAccount(account)) {
    return error(t("mutation:opening"), t);
  }
  if (isIncomeAccount(account) && booking.value > 0) {
    return error(t("mutation:incomeDebit"), t);
  }
  if (isExpenseAccount(account) && booking.value < 0) {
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

  if (!booking.unit) {
    return error(t("unit", { index }), t);
  }
  if (booking.unit === Unit.CURRENCY && !booking.currency) {
    return error(t("currency", { index }), t);
  }
  if (booking.unit === Unit.CRYPTOCURRENCY && !booking.cryptocurrency) {
    return error(t("crypto", { index }), t);
  }
  if (
    booking.unit === Unit.SECURITY &&
    (!booking.symbol || !booking.tradeCurrency)
  ) {
    return error(t("security", { index }), t);
  }
  if (booking.value === 0) {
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
