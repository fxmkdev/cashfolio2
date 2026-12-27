import type { TFunction } from "i18next";

// Only the empty rolling period has no date label in the user's regional format.
export function getReportPeriodLabel(label: string | null, t: TFunction) {
  return label ?? t("calendar:rolling");
}
