import { useTranslation } from "react-i18next";
import {
  getAccountConstraintMessage,
  type AccountManagementContext,
} from "@/shared/accounts/account-presentation";
import { accountConstraint } from "./account-constraint";

export function useAccountActionReason(
  context: AccountManagementContext = "accounts",
) {
  const { t } = useTranslation("mutation");
  return (reason?: string) => {
    const message = getAccountConstraintMessage(reason, context);
    switch (message) {
      case "Archive":
        return t("common:archive");
      case "Unarchive":
        return t("common:unarchive");
      case "Delete":
        return t("common:delete");
      default:
        return accountConstraint(message, t) ?? message;
    }
  };
}
