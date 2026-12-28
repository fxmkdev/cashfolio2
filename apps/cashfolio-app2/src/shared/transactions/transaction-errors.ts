import { parseUtcDayDate } from "../date";
import { RESOURCE_LIMITS } from "../resources/resource-limits";

export const transactionReasons = [
  "opening",
  "gainLossPair",
  "incomeDebit",
  "expenseCredit",
  "missingBookings",
  "missingTransactions",
  "staleEdit",
  "missingTarget",
  "activeTarget",
  "differentTarget",
  "sourceUnit",
  "targetUnit",
  "unitMismatch",
  "invalidDate",
  "dateRequired",
  "positive",
  "incomeDirection",
  "expenseDirection",
  "simpleBalance",
  "simpleUnit",
  "requiredAccount",
  "requiredUnit",
  "nonzero",
  "minimum",
  "missingCurrentAccount",
  "missingAccount",
  "accountMismatch",
  "invalidAmount",
  "zeroSum",
  "currencyRequired",
  "cryptoRequired",
  "securityRequired",
  "counterActive",
  "differentAccount",
  "unsupported",
  "invalidDirection",
  "unitLimit",
  "descriptionLimit",
  "bookingLimit",
  "earlyDate",
  "bulkLimit",
] as const;

export type TransactionIssue = {
  /** One-based position in the submitted editor. */
  booking?: number;
} & (
  | { reason: Exclude<(typeof transactionReasons)[number], "earlyDate"> }
  | { reason: "earlyDate"; date: string }
);

export function transactionError(...issues: TransactionIssue[]) {
  return { code: "transactionValidation", issues } as const;
}

export function isBookingDay(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !!parseUtcDayDate(value)
  );
}

function validIssue(value: unknown): value is TransactionIssue {
  if (
    !value ||
    typeof value !== "object" ||
    !("reason" in value) ||
    !transactionReasons.some((reason) => reason === value.reason)
  )
    return false;
  if (
    "booking" in value &&
    value.booking !== undefined &&
    (typeof value.booking !== "number" ||
      !Number.isSafeInteger(value.booking) ||
      value.booking < 1 ||
      value.booking > RESOURCE_LIMITS.bookingsPerTransaction)
  )
    return false;
  return (
    value.reason !== "earlyDate" ||
    ("date" in value && isBookingDay(value.date))
  );
}

export function transactionIssues(
  error: unknown,
): TransactionIssue[] | undefined {
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "transactionValidation" &&
    "issues" in error &&
    Array.isArray(error.issues) &&
    error.issues.length &&
    error.issues.every(validIssue)
  )
    return error.issues.map((issue: TransactionIssue) => {
      const booking =
        issue.booking === undefined ? {} : { booking: issue.booking };
      return issue.reason === "earlyDate"
        ? { ...booking, reason: issue.reason, date: issue.date }
        : { ...booking, reason: issue.reason };
    });
}
