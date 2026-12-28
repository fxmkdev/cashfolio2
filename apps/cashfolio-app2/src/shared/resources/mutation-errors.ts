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

type Constraint = Omit<MutationError, "isBusy" | "isUncertainOutcome">;

function csvConstraint(issue: CsvFormatIssue): CsvFormatIssue {
  switch (issue.code) {
    case "reference":
      return { code: issue.code, path: issue.path };
    case "headerDisabled":
      return { code: issue.code, header: issue.header };
    default:
      return { code: issue.code };
  }
}

function readConstraint(error: object & { code: unknown }): Constraint {
  switch (error.code) {
    case MEMBERSHIP_CHANGED_CODE:
      return { validationCode: error.code };
    case "statementImportFormat":
      if ("issue" in error && isCsvFormatIssue(error.issue))
        return { csvFormatIssue: csvConstraint(error.issue) };
      break;
    case "importLimit":
      if (
        "limit" in error &&
        (error.limit === "transactions" ||
          error.limit === "totalBookings" ||
          error.limit === "bookingsPerTransaction" ||
          error.limit === "description")
      )
        return { importLimit: error.limit };
      break;
    case "statementRejected": {
      const rejection = statementRejection(error);
      if (rejection) return { statementRejection: rejection };
      break;
    }
    case "transactionValidation": {
      const issues = transactionIssues(error);
      if (issues) return { transactionIssues: issues };
      break;
    }
    case "bookStartAfterBooking":
      if ("date" in error && isBookingDay(error.date))
        return { latestStart: error.date };
      break;
    case "accountConstraint": {
      const issue = "issue" in error && readAccountIssue(error.issue);
      if (issue) return { accountIssue: issue };
      break;
    }
    default: {
      const classIssue = classIssueCode(error);
      if (classIssue) return { classIssue };
      if (isClassNameConflict(error)) {
        const { code, name, language, defaultId } = error;
        return { classConflict: { code, name, language, defaultId } };
      }
    }
  }
  return {};
}

export function getMutationError(error: unknown): MutationError {
  if (error instanceof ResourceLimitError) {
    return {
      resourceCode: error.code,
      isBusy: false,
      isUncertainOutcome: error.code === "cancelled",
    };
  }
  const rejected = { isBusy: false, isUncertainOutcome: false };
  if (
    error instanceof TypeError ||
    (error instanceof Error && error.name === "AbortError")
  )
    return { ...rejected, isUncertainOutcome: true };
  if (typeof error === "object" && error !== null && "code" in error) {
    if (error.code === ACCOUNT_BOOK_BUSY_CODE)
      return { ...rejected, isBusy: true };
    return { ...rejected, ...readConstraint(error) };
  }
  if (!(error instanceof Error)) return rejected;
  if (
    /failed to fetch|network error|networkerror|load failed|fetch failed/i.test(
      error.message,
    )
  )
    return { ...rejected, isUncertainOutcome: true };
  if (error.message === ACCOUNT_BOOK_BUSY_MESSAGE)
    return { ...rejected, isBusy: true };
  return { ...rejected, ...legacyMutationError(error.message) };
}
