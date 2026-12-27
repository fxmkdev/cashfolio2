// Existing domain validators also supply disabled-action reasons and form errors.
// Keep their text local and send only a recognized code over the mutation boundary.
export const accountIssues = {
  childClasses: "Move or delete child classes first",
  hasAccounts: "Cannot delete group because it contains accounts",
  hasGroups: "Cannot delete group because it contains sub-groups",
  hasActiveAccounts: "Cannot archive group because it contains active accounts",
  hasActiveGroups: "Cannot archive group because it contains active sub-groups",
  hasCategories: "Cannot delete category group because it contains categories",
  hasCategoryGroups:
    "Cannot delete category group because it contains sub-category groups",
  hasActiveCategories:
    "Cannot archive category group because it contains active categories",
  hasActiveCategoryGroups:
    "Cannot archive category group because it contains active sub-category groups",
  categoryHasBookings: "Cannot delete category because it has bookings",
  categoryParentArchived:
    "Cannot unarchive category because its parent category group is archived",
  categoryGroupParentArchived:
    "Cannot unarchive category group because its parent category group is archived",
  categoryArchivedParent:
    "Active categories and category groups cannot belong to an archived category group.",
  categoryIncompatible:
    "The selected category group is not compatible with this category.",
  categorySelf: "A category group cannot be its own parent.",
  categoryDescendant:
    "A category group cannot be moved under one of its subgroups.",
  categoryTypeLocked: "Category type cannot be changed.",
  categoryGroupLocked: "Category group type cannot be changed.",
  noAccount: "This account is no longer available.",
  parentArchived:
    "Cannot unarchive account because its parent group is archived",
  groupParentArchived:
    "Cannot unarchive group because its parent group is archived",
  hasBookings: "Cannot delete account because it has bookings",
  hasBalance:
    "Cannot archive account because its current or scheduled balance is not 0",
  duplicateAccount: "An account with this name already exists in this group",
  duplicateGroup: "A group with this name already exists",
  duplicateCategory:
    "A category with this name already exists in this category group",
  duplicateCategoryGroup: "A category group with this name already exists",
  noCategory: "This category is no longer available.",
  nameRequired: "Name is required",
  nameLong: "Name cannot exceed 255 characters.",
  invalid: "Check the value and try again.",
  unitRequired: "Unit is required",
  currencyRequired: "Currency is required",
  currencyLong: "Currency cannot exceed 64 characters.",
  cryptoRequired: "Cryptocurrency is required",
  cryptoLong: "Cryptocurrency cannot exceed 64 characters.",
  symbolRequired: "Symbol is required",
  symbolLong: "Symbol cannot exceed 64 characters.",
  tradeRequired: "Trade currency is required",
  tradeLong: "Trade currency cannot exceed 64 characters.",
  self: "A group cannot be its own parent",
  descendant: "A group cannot be moved under one of its sub-groups",
  inheritParent: "Cash-flow inclusion is inherited from the parent group.",
  inheritSelected: "Cash-flow inclusion is inherited from the selected group.",
  rootCurrency:
    "Only root-level currency accounts can be included in cash flow directly.",
  cashGroup:
    "Groups included in cash flow can contain only currency accounts and account sub-groups.",
  cashCurrency:
    "Groups included in cash flow can contain only currency accounts.",
  cashGroups: "Groups included in cash flow must contain only account groups.",
  cashSubtree:
    "Groups included in cash flow must contain only currency accounts",
  cashSubgroups:
    "Groups included in cash flow must contain only account groups",
  cashOnly: "Only currency accounts can be included in cash flow",
  cashGroupOnly: "Only account groups can be included in cash flow",
  trackingCurrency:
    "Total portfolio value tracking is only available for currency accounts",
  incompatible:
    "The selected group is not compatible with this account or category",
  archivedParent:
    "Active accounts and groups cannot belong to an archived group",
  accountsMissing:
    "One or more selected accounts are no longer available in this account book. Refresh and try again.",
  currencyAccountsMissing:
    "One or more selected accounts are no longer available as currency accounts in this account book. Refresh and try again.",
  unitLocked: "Account unit cannot be changed",
  typeLocked: "Account type cannot be changed",
  groupLocked: "Group type cannot be changed",
  openingInvalid: "Opening balance is invalid.",
  noParent:
    "The selected parent is no longer available. Refresh and choose another parent.",
  noClass:
    "The selected asset class is no longer available. Refresh and choose another class.",
  confirmationMismatch: "Account book name confirmation does not match.",
  confirmationRequired: "Account book name confirmation is required.",
  bookNameRequired: "Account book name is required.",
  referenceRequired: "Reference currency is required.",
  referenceInvalid: "Reference currency is invalid.",
  startRequired: "Start date is required.",
  startInvalid: "Start date is invalid.",
  startFuture: "Start date cannot be in the future.",
} as const;
export type AccountIssue = keyof typeof accountIssues;
const codes = new Map<string, AccountIssue>(
  (Object.keys(accountIssues) as AccountIssue[]).map((code) => [
    accountIssues[code],
    code,
  ]),
);
export function accountIssueFor(message: string) {
  return codes.get(message);
}
export function readAccountIssue(value: unknown): AccountIssue | undefined {
  if (typeof value === "string" && Object.hasOwn(accountIssues, value))
    return value as AccountIssue;
}
