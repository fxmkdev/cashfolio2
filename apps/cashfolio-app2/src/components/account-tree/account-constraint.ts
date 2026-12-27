import type { TFunction } from "i18next";

// Shared by save feedback and disabled action descriptions during the migration
// from English constraints to error codes.
export function accountConstraint(
  message: string | undefined,
  t: TFunction<"mutation">,
) {
  switch (message) {
    case "Move or delete child classes first":
      return t("childClasses");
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
