import { transactionError } from "@/shared/transactions/transaction-errors";
import type { MoneyInput } from "../../shared/money";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../../.prisma-client/enums";
import { isBeforeDate } from "../../shared/date";
import { formatUtcDate, startOfUtcDay } from "../../shared/date";
import {
  getAccountUnitIdentifier,
  getBookingUnitIdentifier,
  isBookingValueCompatibleWithAccountType,
} from "../../shared/accounts/account-utils";

export type RebookBookingValidationInput = {
  accountId: string;
  date: Date;
  unit: Unit;
  currency: string | null;
  cryptocurrency: string | null;
  symbol: string | null;
  tradeCurrency: string | null;
  value: MoneyInput;
};

export type RebookTargetAccountValidationInput = {
  id: string;
  isActive: boolean;
  unit: Unit | null;
  currency: string | null;
  cryptocurrency: string | null;
  symbol: string | null;
  tradeCurrency: string | null;
  type: AccountType;
  equityAccountSubtype: EquityAccountSubtype | null;
};

export function validateRebookBookingTarget(args: {
  booking: RebookBookingValidationInput;
  targetAccount: RebookTargetAccountValidationInput;
  allowArchivedTarget?: boolean;
  accountBookStartDate?: Date;
  sourceTransactionContainsOpeningBalancesBooking?: boolean;
}) {
  const {
    booking,
    targetAccount,
    accountBookStartDate,
    sourceTransactionContainsOpeningBalancesBooking,
  } = args;

  if (!targetAccount.isActive && !args.allowArchivedTarget) {
    throw transactionError({ reason: "activeTarget" });
  }

  if (booking.accountId === targetAccount.id) {
    throw transactionError({ reason: "differentTarget" });
  }

  if (sourceTransactionContainsOpeningBalancesBooking) {
    throw transactionError({ reason: "opening" });
  }

  if (
    targetAccount.type === AccountType.EQUITY &&
    targetAccount.equityAccountSubtype === EquityAccountSubtype.OPENING_BALANCES
  ) {
    throw transactionError({ reason: "opening" });
  }

  if (!accountBookStartDate) {
    throw new Error(
      "Account book start date is required for date-range validation.",
    );
  }

  const bookingDay = startOfUtcDay(booking.date);
  const accountBookStartDay = startOfUtcDay(accountBookStartDate);
  if (isBeforeDate(bookingDay, accountBookStartDay)) {
    throw transactionError({
      reason: "earlyDate",
      date: formatUtcDate(accountBookStartDay),
    });
  }

  const bookingUnitIdentifier = getBookingUnitIdentifier(booking);
  if (!bookingUnitIdentifier) {
    throw transactionError({ reason: "sourceUnit" });
  }

  if (targetAccount.unit) {
    const targetUnitIdentifier = getAccountUnitIdentifier(targetAccount);
    if (!targetUnitIdentifier) {
      throw transactionError({ reason: "targetUnit" });
    }

    if (bookingUnitIdentifier !== targetUnitIdentifier) {
      throw transactionError({ reason: "unitMismatch" });
    }
  }

  if (!isBookingValueCompatibleWithAccountType(booking.value, targetAccount)) {
    if (
      targetAccount.type === AccountType.EQUITY &&
      targetAccount.equityAccountSubtype === EquityAccountSubtype.INCOME
    ) {
      throw transactionError({ reason: "incomeDebit" });
    }

    if (
      targetAccount.type === AccountType.EQUITY &&
      targetAccount.equityAccountSubtype === EquityAccountSubtype.EXPENSE
    ) {
      throw transactionError({ reason: "expenseCredit" });
    }
  }
}
