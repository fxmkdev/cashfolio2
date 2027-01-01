import type { FundScope, FundSummary } from "@/shared/reporting/flow-of-funds";
import type { ReportDisplay } from "../-display";
import type { FlowItem, ValuationMode } from "./chart-model";

type Model = Pick<ReportDisplay, "amount" | "fundMovements">;

// Sankey widths are positive. Restore the financial sign for amounts and
// underlying totals, including the reversed result link in valuation detail.
export function ribbonFigure(
  model: Model,
  scope: FundScope,
  mode: ValuationMode,
  item: FlowItem,
  summary: FundSummary,
) {
  const { node, amount, direction } = item;
  const negative = amount === 0 ? 0 : -amount;
  const incoming = direction === "inflows";
  if (item.valuation) {
    const positive = item.id === "balance" ? !incoming : incoming;
    return model.amount(
      positive ? amount : negative,
      model.fundMovements(scope, node ?? summary).valuation.issue,
    );
  }
  if (!node) {
    const figures = model.fundMovements(scope, summary);
    return model.amount(
      incoming ? negative : amount,
      mode === "exclude" ? figures.movement.issue : figures.change.issue,
    );
  }
  const netted = node.netWeight !== undefined;
  return model.amount(
    netted && !incoming ? negative : amount,
    node.sourceIssues?.[netted ? "movement" : direction],
  );
}

export function ribbonDisplay(
  display: ReportDisplay | undefined,
  scope: FundScope,
  mode: ValuationMode,
  summary: FundSummary,
) {
  if (!display) return;
  return {
    ...display,
    ribbon: (item: FlowItem) =>
      ribbonFigure(display, scope, mode, item, summary),
    valuation: (amount: number) =>
      display.amount(
        amount,
        display.fundMovements(scope, summary).valuation.issue,
      ),
  };
}
export type RibbonDisplay = ReturnType<typeof ribbonDisplay>;
