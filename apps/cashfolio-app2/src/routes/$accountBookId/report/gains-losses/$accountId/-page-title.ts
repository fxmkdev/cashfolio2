import type { BookNames } from "@/shared/accounts/book-names";
import type { TFunction } from "i18next";
import { reconciliationTargetLabel } from "@/shared/reporting/report-labels";
import type { PeriodGainLossReconciliation } from "@/shared/reporting/gain-loss-reconciliation";

export function getGainLossReconciliationPageTitle(
  reconciliation: PeriodGainLossReconciliation | null | undefined,
  t: TFunction<string>,
  book?: BookNames,
): string {
  return reconciliation
    ? reconciliationTargetLabel(reconciliation.target, t, book)
    : t("reports:reconciliation");
}
