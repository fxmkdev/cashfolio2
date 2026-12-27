import type { TFunction } from "i18next";
export type ReportingGrouping = "accountStructure" | "assetClass";

export function reportingGroupingOptions(t: TFunction<string>) {
  return [
    { value: "accountStructure", label: t("reports:structure") },
    { value: "assetClass", label: t("reports:assetClass") },
  ] satisfies Array<{ value: ReportingGrouping; label: string }>;
}

export function isReportingGrouping(
  value: unknown,
): value is ReportingGrouping {
  return value === "accountStructure" || value === "assetClass";
}
