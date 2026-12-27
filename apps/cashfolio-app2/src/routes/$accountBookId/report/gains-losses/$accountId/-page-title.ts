import type { TFunction } from "i18next";
import type { PeriodGainLossReconciliation } from "@/shared/reporting/gain-loss-reconciliation";

export function getGainLossReconciliationPageTitle(
  reconciliation: PeriodGainLossReconciliation | null | undefined,
  t: TFunction<string>,
): string {
  return reconciliation
    ? `${reconciliation.target.accountName} · ${reconciliation.target.unitLabel}`
    : t("reports:reconciliation");
}
