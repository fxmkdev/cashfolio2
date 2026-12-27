import type { TFunction } from "i18next";
import type { MutationError } from "@/shared/resources/mutation-errors";
import { formatUtcDateForLocale } from "@/shared/date";
import type { UserLocale } from "@/user-locale";

export function mutationMessage(
  error: MutationError,
  t: TFunction<"mutation">,
  locale: UserLocale,
) {
  if (error.isUncertainOutcome) return t("uncertain");
  if (error.isBusy) return t("busy");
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

function accountConstraint(message: string, t: TFunction<"mutation">) {
  switch (message) {
    case "Cannot delete group because it contains accounts":
      return t("hasAccounts");
    case "Cannot delete group because it contains sub-groups":
      return t("hasGroups");
    case "Cannot archive group because it contains active accounts":
      return t("hasActiveAccounts");
    case "Cannot archive group because it contains active sub-groups":
      return t("hasActiveGroups");
    case "Cannot delete category group because it contains categories":
      return t("hasCategories");
    case "Cannot delete category group because it contains sub-category groups":
      return t("hasCategoryGroups");
    case "Cannot archive category group because it contains active categories":
      return t("hasActiveCategories");
    case "Cannot archive category group because it contains active sub-category groups":
      return t("hasActiveCategoryGroups");
    case "Cannot delete category because it has bookings":
      return t("categoryHasBookings");
    case "Cannot unarchive category because its parent category group is archived":
      return t("categoryParentArchived");
    case "Cannot unarchive category group because its parent category group is archived":
      return t("categoryGroupParentArchived");
    case "This account is no longer available.":
      return t("noAccount");
    case "Cannot unarchive account because its parent group is archived":
      return t("parentArchived");
    case "Cannot unarchive group because its parent group is archived":
      return t("groupParentArchived");
    case "Cannot delete account because it has bookings":
      return t("hasBookings");
    case "Cannot archive account because its current or scheduled balance is not 0":
      return t("hasBalance");
    case "An account with this name already exists in this group":
      return t("duplicateAccount");
    case "A group with this name already exists":
      return t("duplicateGroup");
    case "A category with this name already exists in this category group":
      return t("duplicateCategory");
    case "A category group with this name already exists":
      return t("duplicateCategoryGroup");
    case "This category is no longer available.":
      return t("noCategory");
  }
}

function legacyConstraint(
  message: string,
  t: TFunction<"mutation">,
  locale: UserLocale,
) {
  switch (message) {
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
  const start =
    /Date cannot be before account book start date \((\d{4}-\d{2}-\d{2})\)\./.exec(
      message,
    );
  if (start) {
    const date = new Date(start[1]);
    if (Number.isFinite(date.getTime()))
      return t("earlyDate", { date: formatUtcDateForLocale(date, locale) });
  }
  return t("failed");
}
