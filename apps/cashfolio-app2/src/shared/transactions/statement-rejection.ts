import {
  isBookingDay,
  transactionIssues,
  type TransactionIssue,
} from "./transaction-errors";

const reasons = [
  "invalid",
  "unitLimit",
  "descriptionLimit",
  "invalidDate",
  "currencyRequired",
  "cryptoRequired",
  "securityRequired",
  "minimum",
  "sum",
  "unitMismatch",
  "incomeDebit",
  "expenseCredit",
  "gainLossPair",
  "opening",
] as const;
export type StatementRejection =
  { reason: (typeof reasons)[number] } | { reason: "earlyDate"; date: string };

function statementIssue(issue: TransactionIssue): StatementRejection {
  switch (issue.reason) {
    case "earlyDate":
      return { reason: issue.reason, date: issue.date };
    case "accountMismatch":
      return { reason: "unitMismatch" };
    case "zeroSum":
      return { reason: "sum" };
    default:
      return {
        reason: reasons.find((value) => value === issue.reason) ?? "invalid",
      };
  }
}

// A booking number identifies a row only within one transaction in the batch.
export function rethrowStatementError(error: unknown): never {
  const issue = transactionIssues(error)?.[0];
  if (!issue) throw error;
  throw { code: "statementRejected", ...statementIssue(issue) };
}

export function statementRejection(
  error: unknown,
): StatementRejection | undefined {
  if (
    typeof error !== "object" ||
    !error ||
    !("code" in error) ||
    error.code !== "statementRejected" ||
    !("reason" in error)
  )
    return;
  if (
    error.reason === "earlyDate" &&
    "date" in error &&
    isBookingDay(error.date)
  )
    return { reason: "earlyDate", date: error.date };
  const reason = reasons.find((value) => value === error.reason);
  return reason ? { reason } : undefined;
}
