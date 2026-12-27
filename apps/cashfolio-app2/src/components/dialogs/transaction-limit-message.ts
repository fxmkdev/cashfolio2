import type { TFunction } from "i18next";
import {
  RESOURCE_LIMITS,
  type TransactionLimit,
} from "@/shared/resources/resource-limits";
export function transactionLimitMessage(
  limit: TransactionLimit,
  t: TFunction<"mutation"> | TFunction<"transactions">,
  locale: string,
) {
  const max = RESOURCE_LIMITS[limit].toLocaleString(locale);
  switch (limit) {
    case "transactions":
      return t("importLimits:transactions", { max });
    case "totalBookings":
      return t("importLimits:totalBookings", { max });
    case "bookingsPerTransaction":
      return t("importLimits:bookingsPerTransaction", { max });
    case "description":
      return t("importLimits:description", { max });
  }
}
