import type { AgGridReactProps } from "ag-grid-react";

type Columns = AgGridReactProps["columnDefs"];

// AG Grid appends new columns when maintaining order. Let the view place them
// when its layout changes, e.g. when Balance appears before Actions.
export function hasSameColumns(previous: Columns, next: Columns): boolean {
  if (previous === next) return true;
  if (!previous || !next || previous.length !== next.length) return false;
  return previous.every((column, index) => {
    const other = next[index];
    if (column === other) return true;
    if ("children" in column || "children" in other) {
      return (
        "children" in column &&
        "children" in other &&
        column.groupId === other.groupId &&
        hasSameColumns(column.children, other.children)
      );
    }
    const id = column.colId ?? column.field;
    return id != null && id === (other.colId ?? other.field);
  });
}
