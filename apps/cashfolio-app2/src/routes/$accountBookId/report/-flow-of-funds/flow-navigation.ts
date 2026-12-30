import type { FundNode } from "@/shared/reporting/flow-of-funds";
import type { ReportingGrouping } from "@/shared/reporting/reporting-grouping";
import type { useFlowState } from "./use-flow-state";
import type { FlowItem, ValuationMode } from "./chart-model";

export function sourceNavigation(
  { scope, paths, valuationMode }: ReturnType<typeof useFlowState>["state"],
  update: ReturnType<typeof useFlowState>["update"],
  sources: FundNode[],
  grouping: ReportingGrouping,
) {
  // Preserve existing Account Structure paths when adding Asset Class.
  const root =
    scope + ":" + (grouping === "accountStructure" ? "" : grouping + ":");
  const key = root + "focus";
  const detailKey = root + "valuation:focus";
  const path = paths[key] ?? [];
  const inDetail =
    valuationMode === "net" &&
    path[0] === "valuation" &&
    sources.some((n) => n.id === "valuation" && n.children.length);

  return {
    mode: valuationMode,
    inDetail,
    path: inDetail ? (paths[detailKey] ?? []) : path,
    onFocus(item?: FlowItem) {
      update({
        paths: {
          ...paths,
          [inDetail ? detailKey : key]: item
            ? [item.direction, ...item.path]
            : [],
        },
      });
    },
    onDetail(open: boolean) {
      update({
        paths: { ...paths, [key]: open ? ["valuation"] : [], [detailKey]: [] },
      });
    },
    onMode(next: ValuationMode) {
      // Net detail and gross valuation groups belong to their display mode.
      const valuation = path[0] === "valuation" || path[1] === "valuation";
      update({
        valuationMode: next,
        paths: valuation ? { ...paths, [key]: [], [detailKey]: [] } : paths,
      });
    },
  };
}
