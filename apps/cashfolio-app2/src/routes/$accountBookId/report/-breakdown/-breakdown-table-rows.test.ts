import { describe, expect, test } from "vitest";
import {
  flattenBreakdownHierarchyRows,
  sumTopLevelBreakdownHierarchyAmount,
} from "./-breakdown-table-rows";
import type { BreakdownHierarchyNode } from "./-breakdown-drill";
import type { CategoryAverages } from "./-use-breakdown-averages";

describe("flattenBreakdownHierarchyRows", () => {
  test("flattens hierarchy nodes with parent-child ids", () => {
    const hierarchy: BreakdownHierarchyNode[] = [
      {
        id: "group:asset",
        label: "Assets",
        kind: "group",
        amount: 1400,
        children: [
          {
            id: "group:cash",
            label: "Cash",
            kind: "group",
            amount: 700,
            children: [
              {
                id: "account:checking",
                label: "Checking",
                kind: "account",
                amount: 700,
                children: [],
              },
            ],
          },
          {
            id: "account:brokerage",
            label: "Brokerage",
            kind: "account",
            amount: 700,
            children: [],
          },
        ],
      },
      {
        id: "account:standalone",
        label: "Standalone",
        kind: "account",
        amount: 100,
        children: [],
      },
    ];

    expect(flattenBreakdownHierarchyRows(hierarchy)).toEqual([
      {
        id: "group:asset",
        parentId: undefined,
        name: "Assets",
        kind: "group",
        value: 1400,
      },
      {
        id: "group:cash",
        parentId: "group:asset",
        name: "Cash",
        kind: "group",
        value: 700,
      },
      {
        id: "account:checking",
        parentId: "group:cash",
        name: "Checking",
        kind: "account",
        value: 700,
      },
      {
        id: "account:brokerage",
        parentId: "group:asset",
        name: "Brokerage",
        kind: "account",
        value: 700,
      },
      {
        id: "account:standalone",
        parentId: undefined,
        name: "Standalone",
        kind: "account",
        value: 100,
      },
    ]);
  });

  test("returns empty array for empty hierarchy", () => {
    expect(flattenBreakdownHierarchyRows([])).toEqual([]);
  });

  test("preserves the current order and amounts and adds historical groups and children by ID", () => {
    const averages: CategoryAverages = {
      skipped: 0,
      total: 410,
      rows: [
        {
          id: "group:food",
          kind: "group",
          name: "Food",
          parentId: undefined,
          average: 400,
        },
        {
          id: "account:groceries",
          kind: "account",
          name: "Groceries",
          parentId: "group:food",
          average: 400,
        },
        {
          id: "account:bus",
          kind: "account",
          name: "Bus",
          parentId: undefined,
          average: 10,
        },
      ],
    };
    const rows = flattenBreakdownHierarchyRows(
      [
        {
          id: "account:new",
          kind: "account",
          label: "New",
          amount: 125,
          children: [],
        },
        {
          id: "account:bus",
          kind: "account",
          label: "Bus",
          amount: 15,
          children: [],
        },
      ],
      averages,
      (_id, name) => (name === "Food" ? "Essen" : name),
    );
    expect(
      rows.map((row) => [row.name, row.value, row.average, row.parentId]),
    ).toEqual([
      ["New", 125, 0, undefined],
      ["Bus", 15, 10, undefined],
      ["Essen", 0, 400, undefined],
      ["Groceries", 0, 400, "group:food"],
    ]);
    expect(flattenBreakdownHierarchyRows([], averages)).toEqual(
      averages.rows.map((row) => ({ ...row, value: 0 })),
    );
  });

  test("keeps an unavailable period amount distinct from zero on historical rows", () => {
    const groceries = {
      id: "account:groceries",
      name: "Groceries",
      kind: "account" as const,
      parentId: undefined,
    };
    const rows = flattenBreakdownHierarchyRows(
      [],
      {
        skipped: 0,
        total: 45,
        rows: [
          { ...groceries, average: 30 },
          { ...groceries, id: "account:travel", name: "Travel", average: 15 },
        ],
      },
      undefined,
      [groceries],
    );
    expect(
      rows.map(({ name, value, average }) => [name, value, average]),
    ).toEqual([
      ["Groceries", null, 30],
      ["Travel", 0, 15],
    ]);
  });

  test("distinguishes unvalued activity from an inactive category", () => {
    const item = { id: "account:bus", kind: "account" as const };
    const [row] = flattenBreakdownHierarchyRows(
      [{ ...item, label: "Bus", amount: 15, children: [] }],
      {
        skipped: 1,
        total: null,
        rows: [{ ...item, name: "Bus", parentId: undefined, average: null }],
      },
    );
    expect(row.average).toBeNull();
    expect(row.value).toBe(15);
  });
});

describe("sumTopLevelBreakdownHierarchyAmount", () => {
  test("sums only top-level hierarchy amounts", () => {
    const hierarchy: BreakdownHierarchyNode[] = [
      {
        id: "group:asset",
        label: "Assets",
        kind: "group",
        amount: 1400,
        children: [
          {
            id: "group:cash",
            label: "Cash",
            kind: "group",
            amount: 700,
            children: [
              {
                id: "account:checking",
                label: "Checking",
                kind: "account",
                amount: 700,
                children: [],
              },
            ],
          },
        ],
      },
      {
        id: "account:standalone",
        label: "Standalone",
        kind: "account",
        amount: 100,
        children: [],
      },
    ];

    expect(sumTopLevelBreakdownHierarchyAmount(hierarchy)).toBe(1500);
  });

  test("returns zero for empty hierarchy", () => {
    expect(sumTopLevelBreakdownHierarchyAmount([])).toBe(0);
  });
});
