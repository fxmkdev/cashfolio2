import { moneyRound2, moneySum, type Money } from "../../../shared/money";
import type { FundDisplay } from "../../../shared/reporting/flow-of-funds";

// Absent means no relevant activity. A measured zero (even before rounding)
// still counts toward the available subtotal of an incomplete parent.
export type Status = "valued" | "partial" | "unavailable";
export function combine(left?: Status, right?: Status): Status | undefined {
  if (!left) return right;
  return !right || left === right ? left : "partial";
}

export type AllocationStatus = {
  allocationStatus?: Status;
  valuationStatus?: Status;
  changeStatus?: Status;
  availableMovement?: Money;
  availableChange?: Money;
};

export function status(valued: boolean, missing: boolean): Status | undefined {
  return missing
    ? valued
      ? "partial"
      : "unavailable"
    : valued
      ? "valued"
      : undefined;
}

export function displayStatus(
  { valuationStatus, changeStatus, availableChange }: AllocationStatus,
  change: Money,
): FundDisplay {
  return {
    ...(valuationStatus &&
      valuationStatus !== "valued" && { valuationIssue: valuationStatus }),
    ...(changeStatus &&
      changeStatus !== "valued" && { changeIssue: changeStatus }),
    ...(availableChange &&
      !availableChange.eq(change) && {
        availableChange: moneyRound2(availableChange).toNumber(),
      }),
  };
}

export function rollup(
  children: {
    state: AllocationStatus;
    exact: { movement: Money; change: Money };
  }[],
): AllocationStatus {
  const result: AllocationStatus = {};
  for (const child of children) {
    result.allocationStatus = combine(
      result.allocationStatus,
      child.state.allocationStatus,
    );
    result.valuationStatus = combine(
      result.valuationStatus,
      child.state.valuationStatus,
    );
    result.changeStatus = combine(
      result.changeStatus,
      child.state.changeStatus,
    );
  }
  if (children.some((child) => child.state.availableMovement))
    result.availableMovement = moneySum(
      children.map(
        (child) => child.state.availableMovement ?? child.exact.movement,
      ),
    );
  if (children.some((child) => child.state.availableChange))
    result.availableChange = moneySum(
      children.map(
        (child) => child.state.availableChange ?? child.exact.change,
      ),
    );
  return result;
}
