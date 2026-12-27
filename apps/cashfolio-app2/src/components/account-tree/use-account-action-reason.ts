import {
  OPENING_BALANCES_ACCOUNT_MANAGEMENT_MESSAGE,
  GAIN_LOSS_ACCOUNT_MANAGEMENT_MESSAGE,
} from "@/shared/accounts/system-managed-equity-subtypes";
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
    if (reason === OPENING_BALANCES_ACCOUNT_MANAGEMENT_MESSAGE)
      return t("transactions:openingAccount");
    if (reason === GAIN_LOSS_ACCOUNT_MANAGEMENT_MESSAGE)
      return t("transactions:gainAccount");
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
