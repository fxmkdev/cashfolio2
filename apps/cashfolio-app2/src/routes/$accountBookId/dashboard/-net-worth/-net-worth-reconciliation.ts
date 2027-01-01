import {
  moneyAdd,
  moneyIsZero,
  moneyRound2,
  moneySubtract,
  type MoneyInput,
  toMoneyNumber,
} from "@/shared/money";

export type NetWorthReconciliationModel = {
  hasMismatch: boolean;
  baselineSource: "previous-period" | "opening-balance";
  baselineNetWorth: number;
  expectedNetWorth: number;
  currentNetWorth: number;
  difference: number;
};

function roundToCents(value: MoneyInput): number {
  return toMoneyNumber(moneyRound2(value));
}

export function buildNetWorthReconciliationModel(args: {
  baselineNetWorth: number;
  baselineSource: "previous-period" | "opening-balance";
  currentNetWorth: number;
  totalReturn: number;
}): NetWorthReconciliationModel {
  const baselineNetWorth = roundToCents(args.baselineNetWorth);
  const expectedNetWorth = roundToCents(
    moneyAdd(baselineNetWorth, args.totalReturn),
  );
  const currentNetWorth = roundToCents(args.currentNetWorth);
  const difference = roundToCents(
    moneySubtract(currentNetWorth, expectedNetWorth),
  );

  return {
    hasMismatch: !moneyIsZero(difference),
    baselineSource: args.baselineSource,
    baselineNetWorth,
    expectedNetWorth,
    currentNetWorth,
    difference,
  };
}

// The baseline depends on the resolved UTC dates, independently of Compare With.
export function getBaselineSource(
  from: string,
  bookStart: string,
): NetWorthReconciliationModel["baselineSource"] {
  return from > bookStart ? "previous-period" : "opening-balance";
}
