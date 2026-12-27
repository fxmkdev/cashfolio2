import type { TFunction } from "i18next";
import type { AccountsMode } from "@/shared/accounts/account-tabs";
import type { AccountManagementContext } from "@/shared/accounts/account-presentation";
import type { RowTarget } from "./grid/rows";

export function getAccountsPageTitle(
  _mode: AccountsMode = "active",
  context: AccountManagementContext = "accounts",
): string {
  if (context === "categories") return "Income & Expense Categories";
  return "Accounts";
}
export function getEntityLabel(
  t: TFunction<"common">,
  nodeType: RowTarget["nodeType"],
  context: AccountManagementContext = "accounts",
): string {
  if (context === "categories")
    return nodeType === "account" ? t("category") : t("categoryGroup");
  return nodeType === "account" ? t("account") : t("group");
}
