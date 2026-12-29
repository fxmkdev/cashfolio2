import { expect, test } from "vitest";
import { hasSameColumns } from "./column-order";

test("keeps order when only column labels or renderers change", () => {
  const previous = [{ field: "date" }, { colId: "actions" }];
  expect(hasSameColumns(previous, previous)).toBe(true);
  expect(
    hasSameColumns(previous, [
      { field: "date", headerName: "Date" },
      { colId: "actions", cellRenderer: () => null },
    ]),
  ).toBe(true);
  expect(hasSameColumns(undefined, previous)).toBe(false);
  expect(hasSameColumns(previous, [...previous].reverse())).toBe(false);
  expect(hasSameColumns(previous, [{ field: "date" }])).toBe(false);
});

test("uses the view's layout when a group or one of its members changes", () => {
  const group = { groupId: "amounts", children: [{ field: "debit" }] };
  expect(hasSameColumns([group], [{ ...group }])).toBe(true);
  expect(hasSameColumns([group], [{ ...group, groupId: "other" }])).toBe(false);
  expect(
    hasSameColumns([group], [{ ...group, children: [{ field: "credit" }] }]),
  ).toBe(false);
  expect(hasSameColumns([group], [{ field: "debit" }])).toBe(false);
});
