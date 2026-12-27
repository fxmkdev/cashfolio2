import type { TFunction } from "i18next";
export const performanceCodes = [
  "beforeStart",
  "negative",
  "missingValue",
  "noCapital",
  "returnMissing",
  "partialPosting",
  "pricing",
  "ambiguous",
  "adjustmentValue",
  "movementValue",
  "complex",
  "convergence",
  "duration",
  "days",
  "withdrawal",
  "multiple",
  "noSolution",
  "range",
  "partialHolding",
  "openingBasis",
  "transferred",
  "closingValueMissing",
  "metadata",
  "adjustmentConversion",
  "unavailable",
] as const;
export type PerformanceCode = (typeof performanceCodes)[number];
export function isPerformanceCode(value: unknown): value is PerformanceCode {
  return performanceCodes.some((code) => code === value);
}
export function performanceMessage(
  code: PerformanceCode,
  t: TFunction<string>,
) {
  switch (code) {
    case "beforeStart":
      return t("reports:beforeStart");
    case "negative":
      return t("reports:negative");
    case "missingValue":
      return t("reports:missingValue");
    case "noCapital":
      return t("reports:noCapital");
    case "returnMissing":
      return t("reports:returnMissing");
    case "partialPosting":
      return t("reports:partialPosting");
    case "pricing":
      return t("reports:pricing");
    case "ambiguous":
      return t("reports:ambiguous");
    case "adjustmentValue":
      return t("reports:adjustmentValue");
    case "movementValue":
      return t("reports:movementValue");
    case "complex":
      return t("reports:complex");
    case "convergence":
      return t("reports:convergence");
    case "duration":
      return t("reports:duration");
    case "days":
      return t("reports:days");
    case "withdrawal":
      return t("reports:withdrawal");
    case "multiple":
      return t("reports:multiple");
    case "noSolution":
      return t("reports:noSolution");
    case "range":
      return t("reports:range");
    case "partialHolding":
      return t("reports:partialHolding");
    case "openingBasis":
      return t("reports:openingBasis");
    case "transferred":
      return t("reports:transferred");
    case "closingValueMissing":
      return t("reports:closingValueMissing");
    case "metadata":
      return t("reports:metadata");
    case "adjustmentConversion":
      return t("reports:adjustmentConversion");
    case "unavailable":
      return t("reports:unavailable");
    default:
      return t("reports:unavailable");
  }
}
