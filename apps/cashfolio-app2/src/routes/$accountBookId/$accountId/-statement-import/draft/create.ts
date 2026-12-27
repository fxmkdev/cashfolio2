import { toMoney } from "@/shared/money";
import { createId } from "@paralleldrive/cuid2";
import { Unit } from "@/.prisma-client/enums";
import { getBookingUnitFields } from "@/shared/transactions/booking-unit-fields";
import { parseUtcDayDate } from "@/shared/date";
import type {
  CurrentAccountForStatementImport,
  StatementImportCsvRow,
  StatementImportDraft,
} from "../types";

export function createStatementImportDraft(args: {
  row: StatementImportCsvRow;
  sourceRowNumber: number;
  currentAccount: CurrentAccountForStatementImport;
}): StatementImportDraft {
  const date = parseUtcDayDate(args.row.date.trim());
  if (!date) {
    throw new Error("Date must be a valid UTC day.");
  }

  const amount = toMoney(args.row.amount.trim());
  const originalText = args.row["original amount"].trim();
  const originalAmount = originalText ? toMoney(originalText) : undefined;
  const originalCurrency =
    args.row["original currency"].trim() === ""
      ? undefined
      : args.row["original currency"].trim();
  const currentUnitFields = getBookingUnitFields(
    args.currentAccount,
    "current account",
  );
  const currentValue = amount.toFixed();
  const isoDate = date.toISOString();
  const description = args.row.description;
  const counterUnitFields =
    originalAmount != null && originalCurrency
      ? {
          unit: Unit.CURRENCY,
          currency: originalCurrency,
        }
      : currentUnitFields;
  const magnitude =
    originalAmount && originalCurrency ? originalAmount.abs() : amount.abs();
  const counterValue = (
    amount.isNegative() ? magnitude : magnitude.negated()
  ).toFixed();

  return {
    id: createId(),
    sourceRowNumber: args.sourceRowNumber,
    currentAccountId: args.currentAccount.id,
    ignored: false,
    date: isoDate,
    amount: currentValue,
    originalAmount: originalAmount?.toFixed(),
    originalCurrency,
    counterAccountId: "",
    description,
    transaction: {
      description,
      bookings: [
        {
          date: isoDate,
          accountId: args.currentAccount.id,
          description: "",
          ...currentUnitFields,
          value: currentValue,
        },
        {
          date: isoDate,
          accountId: "",
          description: "",
          ...counterUnitFields,
          value: counterValue,
        },
      ],
    },
  };
}
