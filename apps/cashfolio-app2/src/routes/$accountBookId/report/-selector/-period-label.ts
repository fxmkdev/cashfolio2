import type { TFunction } from "i18next";

export function getReportPeriodLabel(
  label: string | null,
  t: TFunction,
  multiYear = false,
  allTime = false,
) {
  if (label === null && allTime) return t("calendar:noCompletedDays");
  if (label === null && multiYear) return t("calendar:noCompleteYears");
  return label ?? t("calendar:rolling");
}
