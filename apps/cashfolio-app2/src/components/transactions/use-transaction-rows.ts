import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import type { TFunction } from "i18next";
import { OPENING_ADJUSTMENT_PREFIX } from "@/shared/accounts/opening-balances";

type DescriptionRow = {
  description: string;
  isVirtualCarryOver?: boolean;
  isOpeningBalancesTransaction: boolean;
  hasBookingDescription?: boolean;
};

export function transactionDescription(
  row: DescriptionRow,
  t: TFunction<"transactions">,
) {
  if (row.isVirtualCarryOver) return t("transactions:carry");
  if (
    row.isOpeningBalancesTransaction &&
    !row.hasBookingDescription &&
    row.description.startsWith(OPENING_ADJUSTMENT_PREFIX)
  ) {
    const name = row.description.slice(OPENING_ADJUSTMENT_PREFIX.length);
    if (name) return t("transactions:openingAdjustment", { name });
  }
  return row.description;
}

// Project the display value once for cells, filters, row actions and details.
export function useTransactionRows<Row extends DescriptionRow>(rows: Row[]) {
  const { t } = useTranslation("transactions");
  return useMemo(
    () =>
      rows.map((row) => {
        const description = transactionDescription(row, t);
        return description === row.description ? row : { ...row, description };
      }),
    [rows, t],
  );
}
