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
  classIssue?: ClassIssueCode;
  classConflict?: ClassNameConflict;
  /** Untrusted legacy constraint. Never display this string directly. */
  message?: string;
};

export function getMutationError(error: unknown): MutationError {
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
    message: error instanceof Error ? error.message : undefined,
    isBusy: false,
    isUncertainOutcome: false,
  };
}
