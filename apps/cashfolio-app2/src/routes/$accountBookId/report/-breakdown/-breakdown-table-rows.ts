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
  average?: number | null;
};

export type UnvaluedRow = Omit<BreakdownTableRow, "value" | "average">;

export type BreakdownTotalFooterRow = {
  id: typeof BREAKDOWN_TOTAL_FOOTER_ROW_ID;
  rowType: "breakdownTotalFooter";
  name: string;
  value: number;
  average?: number | null;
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
  if (averages) {
    // The table hierarchy includes signed amounts that the chart prunes.
    // Preserve the selected period's order. AG Grid attaches additional rows
    // to their parents by ID even when the entire branch was idle this period.
    const historical = new Map(averages.rows.map((row) => [row.id, row]));
    for (const row of rows) {
      const activity = historical.get(row.id);
      row.average = activity ? activity.average : 0;
      historical.delete(row.id);
    }
    for (const row of historical.values()) {
      rows.push({
        ...row,
        name: labelFor?.(row.id, row.name) ?? row.name,
        value: 0,
      });
    }
  }
  return rows;
}

export function sumTopLevelBreakdownHierarchyAmount(
  hierarchy: BreakdownHierarchyNode[],
): number {
  return hierarchy.reduce((sum, node) => sum + node.amount, 0);
}
