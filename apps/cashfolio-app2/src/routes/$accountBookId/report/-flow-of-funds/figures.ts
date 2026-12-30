import type {
  FundNode,
  FundScope,
  FundSummary,
} from "@/shared/reporting/flow-of-funds";
import type { ReportDisplay } from "../-display";
import type { FlowItem, ValuationMode } from "./chart-model";

type Model = Pick<ReportDisplay, "amount" | "flow" | "fundMovements">;

// Cash uses its own valuation residual. Book-wide gains include non-cash
// holdings and must not qualify an otherwise complete cash balance.
function gainIssue(model: Model, scope: FundScope, id = "valuation") {
  if (scope === "cash") return;
  const key = id
    .replace(/^gl:/, "")
    .replace(/^allocation-investment:/, "gain-loss-investment:");
  return model.flow("gainsLosses", key === "valuation" ? "total" : key).issue;
}

export function fundFigures(
  model: Model,
  scope: FundScope,
  row: FundNode | FundSummary,
  kind: "allocation" | "valuation" | "source",
) {
  const flows = model.fundMovements(scope, row);
  const { movement } = flows;
  if (!("id" in row)) {
    const valuation = model.amount(row.valuation, gainIssue(model, scope));
    const issue =
      scope === "all" ? model.flow("totalReturn").issue : movement.issue;
    return { ...flows, valuation, change: model.amount(row.change, issue) };
  }
  if (kind === "source")
    return {
      ...flows,
      valuation: model.amount(row.valuation),
      change: movement,
    };
  const valuation = model.amount(
    row.valuation,
    gainIssue(model, scope, row.id),
  );
  if (kind === "valuation") return { ...flows, valuation, change: valuation };
  const incomplete = movement.issue || valuation.issue;
  const somePriced =
    movement.issue === "partial" ||
    valuation.issue === "partial" ||
    (movement.value !== null && movement.total !== 0) ||
    (valuation.value !== null && valuation.total !== 0);
  // The change is a separate server total. Never sum rounded averages.
  const issue = incomplete && (somePriced ? "partial" : "unavailable");
  return { ...flows, valuation, change: model.amount(row.change, issue) };
}

// Sankey widths are positive. Restore the financial sign for amounts and
// underlying totals, including the reversed result link in valuation detail.
export function ribbonFigure(
  model: Model,
  scope: FundScope,
  mode: ValuationMode,
  item: FlowItem,
) {
  const { node, amount, direction } = item;
  const negative = amount === 0 ? 0 : -amount;
  const incoming = direction === "inflows";
  if (item.valuation) {
    const positive = item.id === "balance" ? !incoming : incoming;
    return model.amount(
      positive ? amount : negative,
      gainIssue(model, scope, node?.id),
    );
  }
  if (!node) {
    const metric =
      scope === "cash"
        ? "cashFlow"
        : mode === "exclude"
          ? "savings"
          : "totalReturn";
    return model.amount(incoming ? negative : amount, model.flow(metric).issue);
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
) {
  if (!display) return;
  return {
    ...display,
    ribbon: (item: FlowItem) => ribbonFigure(display, scope, mode, item),
    valuation: (amount: number) =>
      display.amount(amount, gainIssue(display, scope)),
  };
}
export type RibbonDisplay = ReturnType<typeof ribbonDisplay>;
