import type { TFunction } from "i18next";
import { AccountTrackingMethod } from "@/.prisma-client/enums";

const trackingMethodLabels: Record<AccountTrackingMethod, string> = {
  INDIVIDUAL_UNITS: "Individual Units",
  TOTAL_PORTFOLIO_VALUE: "Total Value",
};

export const accountTrackingMethodOptions = Object.values(
  AccountTrackingMethod,
).map((value) => ({ value, label: trackingMethodLabels[value] }));

export function getAccountTrackingMethodLabel(
  method: AccountTrackingMethod | undefined,
  t?: TFunction<"common">,
): string {
  if (t)
    return method === "TOTAL_PORTFOLIO_VALUE"
      ? t("totalValue")
      : t("individualUnits");
  return trackingMethodLabels[method ?? AccountTrackingMethod.INDIVIDUAL_UNITS];
}
