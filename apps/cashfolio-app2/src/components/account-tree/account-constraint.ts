import {
  accountIssueFor,
  type AccountIssue,
} from "@/shared/accounts/account-issues";
import type { TFunction } from "i18next";

// Literal keys let the extractor check every translation. The record requires
// a renderer whenever a new issue is added to the server contract.
const messages: Record<AccountIssue, (t: TFunction<"mutation">) => string> = {
  childClasses: (t) => t("mutation:childClasses"),
  hasAccounts: (t) => t("mutation:hasAccounts"),
  hasGroups: (t) => t("mutation:hasGroups"),
  hasActiveAccounts: (t) => t("mutation:hasActiveAccounts"),
  hasActiveGroups: (t) => t("mutation:hasActiveGroups"),
  hasCategories: (t) => t("mutation:hasCategories"),
  hasCategoryGroups: (t) => t("mutation:hasCategoryGroups"),
  hasActiveCategories: (t) => t("mutation:hasActiveCategories"),
  hasActiveCategoryGroups: (t) => t("mutation:hasActiveCategoryGroups"),
  categoryHasBookings: (t) => t("mutation:categoryHasBookings"),
  categoryParentArchived: (t) => t("mutation:categoryParentArchived"),
  categoryGroupParentArchived: (t) => t("mutation:categoryGroupParentArchived"),
  noAccount: (t) => t("mutation:noAccount"),
  parentArchived: (t) => t("mutation:parentArchived"),
  groupParentArchived: (t) => t("mutation:groupParentArchived"),
  hasBookings: (t) => t("mutation:hasBookings"),
  hasBalance: (t) => t("mutation:hasBalance"),
  duplicateAccount: (t) => t("mutation:duplicateAccount"),
  duplicateGroup: (t) => t("mutation:duplicateGroup"),
  duplicateCategory: (t) => t("mutation:duplicateCategory"),
  duplicateCategoryGroup: (t) => t("mutation:duplicateCategoryGroup"),
  noCategory: (t) => t("mutation:noCategory"),
  nameRequired: (t) => t("accounts:nameRequired"),
  nameLong: (t) => t("accounts:nameLong"),
  invalid: (t) => t("accounts:invalid"),
  unitRequired: (t) => t("accounts:unitRequired"),
  currencyRequired: (t) => t("accounts:currencyRequired"),
  currencyLong: (t) => t("accounts:currencyLong"),
  cryptoRequired: (t) => t("accounts:cryptoRequired"),
  cryptoLong: (t) => t("accounts:cryptoLong"),
  symbolRequired: (t) => t("accounts:symbolRequired"),
  symbolLong: (t) => t("accounts:symbolLong"),
  tradeRequired: (t) => t("accounts:tradeRequired"),
  tradeLong: (t) => t("accounts:tradeLong"),
  self: (t) => t("accounts:self"),
  descendant: (t) => t("accounts:descendant"),
  inheritParent: (t) => t("accounts:inheritParent"),
  inheritSelected: (t) => t("accounts:inheritSelected"),
  rootCurrency: (t) => t("accounts:rootCurrency"),
  cashGroup: (t) => t("accounts:cashGroup"),
  cashCurrency: (t) => t("accounts:cashCurrency"),
  cashGroups: (t) => t("accounts:cashGroups"),
  cashSubtree: (t) => t("accounts:cashSubtree"),
  cashSubgroups: (t) => t("accounts:cashSubgroups"),
  cashOnly: (t) => t("accounts:cashOnly"),
  cashGroupOnly: (t) => t("accounts:cashGroupOnly"),
  trackingCurrency: (t) => t("accounts:trackingCurrency"),
  incompatible: (t) => t("accounts:incompatible"),
  archivedParent: (t) => t("accounts:archivedParent"),
  accountsMissing: (t) => t("accounts:accountsMissing"),
  currencyAccountsMissing: (t) => t("accounts:currencyAccountsMissing"),
  unitLocked: (t) => t("accounts:unitLocked"),
  typeLocked: (t) => t("accounts:typeLocked"),
  groupLocked: (t) => t("accounts:groupLocked"),
  openingInvalid: (t) => t("accounts:openingInvalid"),
  noParent: (t) => t("mutation:noParent"),
  noClass: (t) => t("mutation:noClass"),
  confirmationMismatch: (t) => t("accounts:confirmationMismatch"),
  confirmationRequired: (t) => t("accounts:confirmationRequired"),
  bookNameRequired: (t) => t("accounts:bookNameRequired"),
  referenceRequired: (t) => t("accounts:referenceRequired"),
  referenceInvalid: (t) => t("accounts:referenceInvalid"),
  startRequired: (t) => t("accounts:startRequired"),
  startInvalid: (t) => t("accounts:startInvalid"),
  startFuture: (t) => t("accounts:startFuture"),
  categoryArchivedParent: (t) => t("organize:archivedCategoryParent"),
  categoryIncompatible: (t) => t("accounts:categoryIncompatible"),
  categorySelf: (t) => t("accounts:categorySelf"),
  categoryDescendant: (t) => t("accounts:categoryDescendant"),
  categoryTypeLocked: (t) => t("accounts:categoryTypeLocked"),
  categoryGroupLocked: (t) => t("accounts:categoryGroupLocked"),
};

export function accountIssueMessage(
  issue: AccountIssue,
  t: TFunction<"mutation">,
) {
  return messages[issue](t);
}

export function accountConstraint(
  message: string | undefined,
  t: TFunction<"mutation">,
) {
  const issue = message && accountIssueFor(message);
  return issue ? accountIssueMessage(issue, t) : undefined;
}

export function accountFieldError(
  message: string | null | undefined,
  t: TFunction<"mutation">,
) {
  if (!message) return null;
  return accountConstraint(message, t) ?? t("accounts:invalid");
}
