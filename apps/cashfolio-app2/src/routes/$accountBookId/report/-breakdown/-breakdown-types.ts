export type BreakdownType = "expense" | "income";

export function isBreakdownType(value: unknown): value is BreakdownType {
  return value === "expense" || value === "income";
}

export type AllocationBreakdownType = "asset" | "liability";

export type BreakdownChartType = "bar" | "table";
export type AllocationChartType = "donut" | "table";
export type GainsLossesChartType = "waterfall" | "table";
