import {
  type AccountIssue,
  readAccountIssue,
} from "../accounts/account-issues";
import {
  isBookingDay,
  transactionIssues,
  type TransactionIssue,
} from "../transactions/transaction-errors";
import {
  statementRejection,
  type StatementRejection,
} from "../transactions/statement-rejection";
import { legacyMutationError } from "./legacy-mutation-error";
import type { TransactionLimit } from "./resource-limits";
import {
  isCsvFormatIssue,
  type CsvFormatIssue,
} from "../statement-import-csv-format/types";
import {
  isClassNameConflict,
  classIssueCode,
  type ClassIssueCode,
  type ClassNameConflict,
} from "../classification/classification-errors";
import { ResourceLimitError, type ResourceErrorCode } from "./resource-error";

export const ACCOUNT_BOOK_BUSY_CODE = "account_book_busy";
export const MEMBERSHIP_CHANGED_CODE = "account_book_membership_changed";
// Only older servers send this exact message instead of the rollback code.
export const ACCOUNT_BOOK_BUSY_MESSAGE =
  "This account book is busy. No changes were saved. Please try again.";

export type MutationError = {
  isBusy: boolean;
  isUncertainOutcome: boolean;
  resourceCode?: ResourceErrorCode;
  validationCode?: typeof MEMBERSHIP_CHANGED_CODE;
  transactionIssues?: TransactionIssue[];
  statementRejection?: StatementRejection;
  importLimit?: TransactionLimit;
  csvFormatIssue?: CsvFormatIssue;
  latestStart?: string;
  classIssue?: ClassIssueCode;
  classConflict?: ClassNameConflict;
  accountIssue?: AccountIssue;
  legacyIssue?: "changed" | "inactive";
};

export function getMutationError(error: unknown): MutationError {
  if (
    typeof error === "object" &&
    error &&
    "code" in error &&
    error.code === "statementImportFormat" &&
    "issue" in error &&
    isCsvFormatIssue(error.issue)
  )
    return {
      csvFormatIssue: error.issue,
      isBusy: false,
      isUncertainOutcome: false,
    };
  if (
    typeof error === "object" &&
    error &&
    "code" in error &&
    error.code === "importLimit" &&
    "limit" in error &&
    (error.limit === "transactions" ||
      error.limit === "totalBookings" ||
      error.limit === "bookingsPerTransaction" ||
      error.limit === "description")
  )
    return {
      importLimit: error.limit,
      isBusy: false,
      isUncertainOutcome: false,
    };
  const rejection = statementRejection(error);
  if (rejection)
    return {
      statementRejection: rejection,
      isBusy: false,
      isUncertainOutcome: false,
    };
  const issues = transactionIssues(error);
  if (issues)
    return {
      transactionIssues: issues,
      isBusy: false,
      isUncertainOutcome: false,
    };
  if (typeof error === "object" && error && "code" in error) {
    if (
      error.code === "bookStartAfterBooking" &&
      "date" in error &&
      isBookingDay(error.date)
    ) {
      return {
        latestStart: error.date,
        isBusy: false,
        isUncertainOutcome: false,
      };
    }
    if (error.code === "accountConstraint" && "issue" in error) {
      const issue = readAccountIssue(error.issue);
      if (issue)
        return {
          accountIssue: issue,
          isBusy: false,
          isUncertainOutcome: false,
        };
    }
  }
  const classIssue = classIssueCode(error);
  if (classIssue)
    return { classIssue, isBusy: false, isUncertainOutcome: false };
  if (isClassNameConflict(error))
    return { isBusy: false, isUncertainOutcome: false, classConflict: error };
  if (error instanceof ResourceLimitError) {
    return {
      resourceCode: error.code,
      isBusy: false,
      isUncertainOutcome: error.code === "cancelled",
    };
  }
  if (typeof error === "object" && error !== null && "code" in error) {
    if (error.code === ACCOUNT_BOOK_BUSY_CODE)
      return { isBusy: true, isUncertainOutcome: false };
    if (error.code === MEMBERSHIP_CHANGED_CODE)
      return {
        validationCode: error.code,
        isBusy: false,
        isUncertainOutcome: false,
      };
  }
  if (
    error instanceof TypeError ||
    (error instanceof Error &&
      (error.name === "AbortError" ||
        /failed to fetch|network error|networkerror|load failed|fetch failed/i.test(
          error.message,
        )))
  ) {
    return { isBusy: false, isUncertainOutcome: true };
  }
  if (
    error instanceof Error &&
    !("code" in error) &&
    error.message === ACCOUNT_BOOK_BUSY_MESSAGE
  ) {
    return { isBusy: true, isUncertainOutcome: false };
  }
  return {
    ...(error instanceof Error && !("code" in error)
      ? legacyMutationError(error.message)
      : {}),
    isBusy: false,
    isUncertainOutcome: false,
  };
}
