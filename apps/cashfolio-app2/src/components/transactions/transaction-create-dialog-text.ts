import type { TFunction } from "i18next";
export function getTransactionCreateDialogText(
  t: TFunction<"transactions">,
  isCopy: boolean,
): {
  title: string;
  submitLabel: string;
} {
  return isCopy
    ? {
        title: t("transactions:copyTitle"),
        submitLabel: t("transactions:createCopy"),
      }
    : {
        title: t("transactions:addTransaction"),
        submitLabel: t("transactions:create"),
      };
}
