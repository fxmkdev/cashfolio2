export type BreakdownType = "expense" | "income";

export function isBreakdownType(value: unknown): value is BreakdownType {
  return value === "expense" || value === "income";
}

export type AllocationBreakdownType = "asset" | "liability";

export type BreakdownChartType = "bar" | "table";
export type AllocationChartType = "donut" | "table";
export type GainsLossesChartType = "waterfall" | "table";

export function isAllocationBreakdownType(
  value: unknown,
): value is AllocationBreakdownType {
  return value === "asset" || value === "liability";
}

export function isBreakdownChartType(
  value: unknown,
): value is BreakdownChartType {
  return value === "bar" || value === "table";
}

export function isAllocationChartType(
  value: unknown,
): value is AllocationChartType {
  return value === "donut" || value === "table";
}

export function isGainsLossesChartType(
  value: unknown,
): value is GainsLossesChartType {
  return value === "waterfall" || value === "table";
}
