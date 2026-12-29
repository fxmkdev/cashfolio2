import { expect, it } from "vitest";
import { countArchivedBalances } from "./archived-balance";
import { account, classes } from "./asset-class-test-fixtures";
import { buildAssetClassTree } from "./asset-class-tree";
import { toAccountGridTreeRow, type TreeRow } from "./rows";
import { buildUnifiedAccountTreeRows } from "@/shared/accounts/archived-account-tree-rows";

function archived(id: string, overrides: Partial<TreeRow> = {}) {
  return account(id, { isActive: false, ...overrides });
}

it.each([
  { balance: -50, expected: 1 },
  { balance: 50, expected: 1 },
  { balance: 0.00000001, expected: 1 },
  { balance: 0, expected: 0 },
  { balance: null, expected: 0 },
])(
  "checks the current native balance ($balance) without a valuation",
  ({ balance, expected }) => {
    const data = toAccountGridTreeRow(
      archived("a", {
        balance,
        openingBalance: 100,
        balanceInReferenceCurrency: null,
      }),
    );
    expect(countArchivedBalances({ data, childrenAfterFilter: null })).toBe(
      expected,
    );
  },
);

it("ignores active accounts, categories, groups and the totals row", () => {
  const rows = [
    account("active"),
    archived("income", { type: "EQUITY", equityAccountSubtype: "INCOME" }),
    archived("expense", { type: "EQUITY", equityAccountSubtype: "EXPENSE" }),
    archived("group", { nodeType: "accountGroup" }),
  ];
  for (const data of rows.map(toAccountGridTreeRow)) {
    expect(countArchivedBalances({ data, childrenAfterFilter: null })).toBe(0);
  }
  expect(
    countArchivedBalances({
      data: {
        id: "__reference_currency_total_footer__",
        rowType: "referenceCurrencyTotalFooter",
        name: "Total",
        balanceInReferenceCurrency: 10,
      },
      childrenAfterFilter: null,
    }),
  ).toBe(0);
});

function counts(rows: TreeRow[]) {
  type Node = Parameters<typeof countArchivedBalances>[0];
  function node(row: TreeRow): Node {
    return {
      data: toAccountGridTreeRow(row),
      childrenAfterFilter: rows
        .filter((child) => child.parentId === row.id)
        .map(node),
    };
  }
  return rows
    .filter((row) => row.nodeType === "accountGroup")
    .map((row) => [row.name, countArchivedBalances(node(row))]);
}

it("counts offsetting balances through a real archived group and a root Archived branch", () => {
  const rows = buildUnifiedAccountTreeRows([
    archived("broker", { nodeType: "accountGroup", parentId: undefined }),
    archived("a", { balance: 50 }),
    archived("b", { balance: -50 }),
    archived("settled", { parentId: undefined, balance: 0 }),
  ]);
  expect(counts(rows)).toEqual([
    ["broker", 2],
    ["Archived", 2],
  ]);
});

it("follows both mixed and fully archived units through nested classes", () => {
  const rows = buildAssetClassTree(
    [account("active"), archived("a"), archived("b", { currency: "EUR" })],
    classes,
  );
  expect(counts(rows)).toEqual(
    expect.arrayContaining([
      ["Equities", 2],
      ["Swiss", 2],
      ["CHF", 1],
      ["EUR", 1],
    ]),
  );
  expect(counts(rows).filter(([name]) => name === "Archived")).toEqual([
    ["Archived", 1],
    ["Archived", 1],
  ]);
});
