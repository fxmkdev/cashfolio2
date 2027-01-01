import type { BreakdownNodeKind } from "@/shared/reporting/breakdown-hierarchy";
import type { BreakdownHierarchyNode } from "./-breakdown-drill";
import type { CategoryAverages } from "./-use-breakdown-averages";

export const BREAKDOWN_TOTAL_FOOTER_ROW_ID = "__breakdown_total_footer__";

export type BreakdownTableRow = {
  id: string;
  parentId: string | undefined;
  name: string;
  accountGroupPath?: string[];
  kind: BreakdownNodeKind;
  value: number | null;
  partial?: boolean;
  average?: number | null;
  baseline?: number | null;
};

export type UnvaluedRow = Omit<
  BreakdownTableRow,
  "value" | "partial" | "average" | "baseline"
>;

export type BreakdownTotalFooterRow = {
  id: typeof BREAKDOWN_TOTAL_FOOTER_ROW_ID;
  rowType: "breakdownTotalFooter";
  name: string;
  value: number | null;
  partial?: boolean;
  average?: number | null;
  baseline?: number | null;
};

export type BreakdownGridRow = BreakdownTableRow | BreakdownTotalFooterRow;

export function isBreakdownTotalFooterRow(
  row: BreakdownGridRow | undefined,
): row is BreakdownTotalFooterRow {
  return !!row && "rowType" in row && row.rowType === "breakdownTotalFooter";
}

export function flattenBreakdownHierarchyRows(
  hierarchy: BreakdownHierarchyNode[],
  averages?: CategoryAverages,
  labelFor?: (id: string, name: string) => string,
  unvaluedRows: UnvaluedRow[] = [],
  comparison?: CategoryAverages,
): BreakdownTableRow[] {
  const rows: BreakdownTableRow[] = [];

  const appendRows = (
    nodes: BreakdownHierarchyNode[],
    parentId: string | undefined,
  ) => {
    for (const node of nodes) {
      rows.push({
        id: node.id,
        parentId,
        name: node.label,
        ...(node.accountGroupPath
          ? { accountGroupPath: node.accountGroupPath }
          : {}),
        kind: node.kind,
        value: node.amount,
      });

      if (node.children.length > 0) {
        appendRows(node.children, node.id);
      }
    }
  };

  appendRows(hierarchy, undefined);
  for (const row of unvaluedRows) {
    rows.push({
      ...row,
      name: labelFor?.(row.id, row.name) ?? row.name,
      value: null,
    });
  }
  // Append comparison-only rows after the existing current and average rows.
  function merge(data: CategoryAverages, key: "baseline" | "average") {
    const prior = new Map(data.rows.map((row) => [row.id, row]));
    for (const row of rows) {
      const activity = prior.get(row.id);
      row[key] = activity ? activity.average : 0;
      prior.delete(row.id);
    }
    for (const { average, ...row } of prior.values()) {
      rows.push({
        ...row,
        name: labelFor?.(row.id, row.name) ?? row.name,
        value: 0,
        ...(averages && { average: 0 }),
        [key]: average,
      });
    }
  }
  if (averages) merge(averages, "average");
  if (comparison) merge(comparison, "baseline");
  return rows;
}

export function comparisonTree(
  current: {
    hierarchy: BreakdownHierarchyNode[];
    tableHierarchy?: BreakdownHierarchyNode[];
    unvaluedRows?: UnvaluedRow[];
  },
  comparison: CategoryAverages | undefined,
  labelFor: (id: string, name: string) => string,
) {
  if (!comparison) return { hierarchy: current.hierarchy };
  const rows = flattenBreakdownHierarchyRows(
    current.tableHierarchy ?? current.hierarchy,
    undefined,
    labelFor,
    current.unvaluedRows,
    comparison,
  );
  const nodes = new Map<string, BreakdownHierarchyNode>();
  for (const row of rows)
    nodes.set(row.id, {
      id: row.id,
      label: row.name,
      kind: row.kind,
      amount: row.value ?? 0,
      children: [],
    });
  const hierarchy: BreakdownHierarchyNode[] = [];
  for (const { id, parentId } of rows) {
    const node = nodes.get(id);
    if (!node) continue;
    const parent = parentId ? nodes.get(parentId) : undefined;
    (parent?.children ?? hierarchy).push(node);
  }
  return { hierarchy, byId: new Map(rows.map((row) => [row.id, row])) };
}

export function sumTopLevelBreakdownHierarchyAmount(
  hierarchy: BreakdownHierarchyNode[],
): number {
  return hierarchy.reduce((sum, node) => sum + node.amount, 0);
}
