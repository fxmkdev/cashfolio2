import {
  classIssueCode,
  isClassNameConflict,
} from "@/shared/classification/classification-errors";
import {
  classIssueMessage,
  classConflictMessage,
} from "@/components/dialogs/mutation-message";
import { getAccountConstraintMessage } from "@/shared/accounts/account-presentation";
import type { TFunction } from "i18next";
import { accountConstraint } from "@/components/account-tree/account-constraint";

// The dialog and drag preview use the same planner. Keep unknown exceptions
// out of both the visible preview and the drag text.
export function moveError(
  error: unknown,
  t: TFunction<"mutation">,
  isCategory = false,
) {
  const issue = classIssueCode(error);
  if (issue) return classIssueMessage(issue, t);
  if (isClassNameConflict(error)) return classConflictMessage(error, t);
  if (!(error instanceof Error)) return t("organize:invalidMove");
  const message = error.message;
  switch (message) {
    case "Select an available sibling for placement.":
      return t("organize:chooseSibling");
    case "Select an available destination.":
    case "Select an available group.":
    case "Accounts cannot contain other items.":
      return t("organize:chooseDestination");
    case "The selected parent is no longer available. Refresh and choose another parent.":
      return t("noParent");
    case "An item is no longer available. Refresh the hierarchy.":
    case "This asset class is no longer available. Refresh and try again.":
      return t("organize:itemMissing");
    case "Select each item only once.":
      return t("organize:duplicateSelection");
    case "Select at least one item.":
    case "Select at least one account or group.":
    case "Choose an account or group.":
      return t("organize:selectItem");
    case "Choose items from the same hierarchy.":
      return t("organize:sameHierarchy");
    case "An item cannot be moved into itself or its descendants.":
    case "A group cannot be moved into itself or its descendants.":
    case "An asset class cannot be moved under itself or one of its descendants.":
      return t("organize:moveCycle");
    case "Active accounts and groups cannot belong to an archived group.":
      return isCategory
        ? t("organize:archivedCategoryParent")
        : t("organize:archivedParent");
    case "Items must use their parent group's Cash Account setting.":
      return t("organize:cashParent");
    case "Only currency accounts can be included in cash flow.":
      return t("organize:currencyOnly");
    default:
      return (
        accountConstraint(
          getAccountConstraintMessage(
            message,
            isCategory ? "categories" : "accounts",
          ),
          t,
        ) ?? t("organize:invalidMove")
      );
  }
}
