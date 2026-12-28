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
import { accountConstraint } from "@/components/account-tree/account-constraint";
import { GAIN_LOSS_SIMPLE_TRANSACTION_INVARIANT_MESSAGE } from "@/shared/transactions/gain-loss-transaction-invariant";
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

  // Older feature handlers still send English constraints. Only display
  // recognized failures until their workflows migrate to structured codes.
  if (!error.message) return t("failed");
  return (
    accountConstraint(error.message, t) ??
    legacyConstraint(error.message, t, locale)
  );
}

function legacyConstraint(
  message: string,
  t: TFunction<"mutation">,
  locale: UserLocale,
) {
  switch (message) {
    case GAIN_LOSS_SIMPLE_TRANSACTION_INVARIANT_MESSAGE:
      return t("gainLossPair");
    case "The selected parent is no longer available. Refresh and choose another parent.":
      return t("noParent");
    case "The selected asset class is no longer available. Refresh and choose another class.":
      return t("noClass");
    case "Opening balance transactions can only be managed from account settings.":
      return t("opening");
    case "The selected transaction changed. Refresh and try again.":
      return t("changed");
    case "Target account must use the same unit as the booking.":
      return t("unitMismatch");
    case "Target account must be active.":
      return t("activeTarget");
    case "Target account was not found.":
      return t("missingTarget");
    case "Target account must be different from the current account.":
      return t("differentTarget");
    case "Source booking unit details are incomplete.":
      return t("sourceUnit");
    case "Target account unit details are incomplete.":
      return t("targetUnit");
    case "Income categories cannot have debit entries.":
      return t("incomeDebit");
    case "Expense categories cannot have credit entries.":
      return t("expenseCredit");
    case "One or more selected bookings no longer exist in this account book. Refresh and try again.":
      return t("missingBookings");
    case "One or more selected transactions no longer exist in this account book. Refresh and try again.":
      return t("missingTransactions");
    case "Target account is no longer active.":
      return t("inactive");
  }
  const latestStart =
    /^Start date cannot be after first non-opening booking date \((\d{4}-\d{2}-\d{2})\)\.$/.exec(
      message,
    );
  // A split transaction can report the same boundary for several bookings.
  // Extract just the first date, never the surrounding server text.
  const earliestBooking =
    /(?:^|Booking \d+: )Date cannot be before account book start date \((\d{4}-\d{2}-\d{2})\)\.(?= Booking \d+: |$)/.exec(
      message,
    );
  const boundary = latestStart ?? earliestBooking;
  const date = boundary && parseUtcDayDate(boundary[1]);
  if (!date) return t("failed");
  const formatted = formatUtcDateForLocale(date, locale);
  return latestStart
    ? t("lateStartDate", { date: formatted })
    : t("earlyDate", { date: formatted });
}
