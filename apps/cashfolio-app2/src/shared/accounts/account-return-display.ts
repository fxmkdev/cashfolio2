import type { TFunction } from "i18next";
import { Temporal } from "../temporal";
import {
  accountReturnExplanation,
  type AccountReturnBasis,
  type AccountReturnResult,
} from "./account-returns";

export function accountReturnBasisLabel(
  basis: AccountReturnBasis,
  t: TFunction<string>,
) {
  return basis === "annualized"
    ? t("reports:annualized")
    : t("reports:cumulative");
}

export function getAccountReturnDisplay(
  result: AccountReturnResult | undefined,
  basis: AccountReturnBasis,
  t: TFunction<string>,
): { value: number | null; explanation: string } {
  const value = result
    ? basis === "cumulative"
      ? result.mwr
      : result.annualizedMwr
    : null;
  const explanation = accountReturnExplanation(result, t);
  if (basis === "cumulative" || !result?.applicable || result.mwr === null)
    return { value, explanation };
  if (value === null) {
    if (result.effectiveStartDate && result.effectiveEndDate) {
      const days = Temporal.PlainDate.from(result.effectiveStartDate).until(
        Temporal.PlainDate.from(result.effectiveEndDate).add({ days: 1 }),
        { largestUnit: "day" },
      ).days;
      if (days < 365)
        return {
          value,
          explanation: t("reports:shortSpan"),
        };
    }
    return {
      value,
      explanation: t("reports:annualUnavailable"),
    };
  }
  return {
    value,
    explanation: t("reports:annualHelp"),
  };
}
