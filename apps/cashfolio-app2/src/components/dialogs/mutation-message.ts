import { transactionLimitMessage } from "./transaction-limit-message";
import { csvFormatMessage } from "./csv-format-message";
import { transactionIssueMessage } from "../transactions/transaction-issue-message";
import type { TFunction } from "i18next";
import {
  MEMBERSHIP_CHANGED_CODE,
  type MutationError,
} from "@/shared/resources/mutation-errors";
import type {
  ClassIssueCode,
  ClassNameConflict,
} from "@/shared/classification/classification-errors";
import { translatedDefaults } from "@/shared/classification/asset-class-names";
import { accountIssueMessage } from "@/components/account-tree/account-constraint";
import { formatUtcDateForLocale, parseUtcDayDate } from "@/shared/date";
import type { StatementRejection } from "@/shared/transactions/statement-rejection";
import type { UserLocale } from "@/user-locale";

export function classConflictMessage(
  conflict: ClassNameConflict,
  t: TFunction<"mutation">,
) {
  const language = {
    en: t("assetClasses:english"),
    de: t("assetClasses:german"),
    es: t("assetClasses:spanish"),
  }[conflict.language];
  const name = conflict.name;
  const label =
    conflict.defaultId && translatedDefaults(t).get(conflict.defaultId);
  return label && label !== name
    ? t("assetClasses:translatedConflict", { label, name, language })
    : t("assetClasses:conflict", { name, language });
}

export function classIssueMessage(
  code: ClassIssueCode,
  t: TFunction<"mutation">,
) {
  switch (code) {
    case "assetClassNameRequired":
      return t("assetClasses:required");
    case "assetClassNameTooLong":
      return t("assetClasses:tooLong");
    case "assetClassMissing":
      return t("organize:itemMissing");
    case "assetClassParentMissing":
      return t("noParent");
    case "assetClassNoDefault":
      return t("assetClasses:noDefault");
    case "assetClassCycle":
      return t("organize:moveCycle");
    case "assetClassHasChildren":
      return t("childClasses");
    case "assetClassReplacement":
      return t("assetClasses:invalidReplacement");
    case "assetClassStale":
      return t("assetClasses:stale");
    case "assetClassDeleteStale":
      return t("assetClasses:deleteStale");
  }
}

function statementRejectionMessage(
  rejection: StatementRejection,
  t: TFunction<"mutation">,
  locale: UserLocale,
) {
  switch (rejection.reason) {
    case "sum":
      return t("statement:sum");
    case "earlyDate": {
      const date = parseUtcDayDate(rejection.date);
      return date
        ? t("earlyDate", { date: formatUtcDateForLocale(date, locale) })
        : t("failed");
    }
    case "invalid":
      return t("failed");
    default:
      return transactionIssueMessage({ reason: rejection.reason }, t, locale);
  }
}

export function mutationMessage(
  error: MutationError,
  t: TFunction<"mutation">,
  locale: UserLocale,
) {
  if (error.isUncertainOutcome) return t("uncertain");
  if (error.isBusy) return t("busy");
  if (error.validationCode === MEMBERSHIP_CHANGED_CODE)
    return t("membershipChanged");
  if (error.statementRejection)
    return statementRejectionMessage(error.statementRejection, t, locale);
  if (error.importLimit)
    return transactionLimitMessage(error.importLimit, t, locale);
  if (error.csvFormatIssue) return csvFormatMessage(error.csvFormatIssue, t);
  if (error.transactionIssues)
    return error.transactionIssues
      .map((issue) => transactionIssueMessage(issue, t, locale))
      .join(" ");
  if (error.latestStart) {
    const date = parseUtcDayDate(error.latestStart);
    return date
      ? t("lateStartDate", { date: formatUtcDateForLocale(date, locale) })
      : t("failed");
  }
  if (error.classIssue) return classIssueMessage(error.classIssue, t);
  if (error.classConflict) return classConflictMessage(error.classConflict, t);
  switch (error.resourceCode) {
    case "provider_request_limit":
      return t("limit");
    case "read_deadline":
      return t("deadline");
    case "history_revision_changed":
      return t("revision");
    case "unknown":
      return t("failed");
  }

  if (error.accountIssue) return accountIssueMessage(error.accountIssue, t);
  if (error.legacyIssue === "changed") return t("changed");
  if (error.legacyIssue === "inactive") return t("inactive");
  return t("failed");
}
