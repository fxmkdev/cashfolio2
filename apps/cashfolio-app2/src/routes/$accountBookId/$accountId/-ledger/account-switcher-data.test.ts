import type { TreeNodeData } from "@mantine/core";
import { describe, expect, it } from "vitest";
import { AccountType, EquityAccountSubtype } from "@/.prisma-client/enums";
import { bookNames } from "@/shared/accounts/book-names";
import {
  buildLedgerAccountSwitcherData,
  buildLedgerCategorySwitcherData,
  filterLedgerAccountNode,
  filterLedgerAccounts,
  type NavigationGroup,
} from "./account-switcher-data";

function group(
  id: string,
  overrides: Partial<NavigationGroup> = {},
): NavigationGroup {
  return {
    id,
    name: id,
    parentGroupId: null,
    isActive: true,
    sortOrder: null,
    ...overrides,
  };
}

function account(
  id: string,
  overrides: Partial<
    Parameters<typeof buildLedgerAccountSwitcherData>[0]["accounts"][number]
  > = {},
) {
  return {
    id,
    name: id,
    groupId: null,
    type: AccountType.BALANCE,
    isActive: true,
    sortOrder: null,
    ...overrides,
  };
}

function flatten(nodes: TreeNodeData[]): TreeNodeData[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children ?? [])]);
}

describe("ledger category switcher data", () => {
  function category(id: string, equityAccountSubtype: EquityAccountSubtype) {
    return {
      ...account(id, { type: AccountType.EQUITY }),
      equityAccountSubtype,
      groupPathOrder: [],
      groupPathSegments: [],
    };
  }

  it("keeps active categories in tab and sibling order and searches translated paths and aliases", () => {
    const rent = {
      ...category("rent", "EXPENSE"),
      name: "Rent",
      groupPathOrder: [
        { id: "home", sortOrder: 0 },
        { id: "flat", sortOrder: 0 },
      ],
      groupPathSegments: ["Home", "Flat"],
    };
    const tree = buildLedgerCategorySwitcherData({
      income: "Einnahmen",
      expenses: "Ausgaben",
      names: bookNames(
        {
          languages: ["en", "de"],
          groups: [
            {
              id: "home",
              name: "Home",
              parentGroupId: null,
              nameTranslations: { de: "Wohnen" },
            },
            {
              id: "flat",
              name: "Flat",
              parentGroupId: "home",
              nameTranslations: { de: "Wohnung" },
            },
          ],
          accounts: [
            {
              id: "rent",
              name: "Rent",
              groupId: "flat",
              nameTranslations: { de: "Miete" },
            },
          ],
        },
        "de",
      ),
      accounts: [
        { ...category("Coffee", "EXPENSE"), sortOrder: 1 },
        rent,
        category("Salary", "INCOME"),
        { ...rent, id: "retired", isActive: false },
        { ...category("Bank", "INCOME"), type: AccountType.BALANCE },
        category("opening", "OPENING_BALANCES"),
        category("gain", "GAIN_LOSS"),
      ],
    });
    const nodes = flatten(filterLedgerAccounts(tree, "", false).data);
    expect(nodes.map((node) => node.label)).toEqual([
      "Einnahmen",
      "Salary",
      "Ausgaben",
      "Wohnen",
      "Wohnung",
      "Miete",
      "Coffee",
    ]);
    expect(tree.accountIds).toEqual(
      new Set(["Salary", "rent", "Coffee", "retired"]),
    );
    expect(tree.archivedAccountIds).toEqual(new Set(["retired"]));
    expect(tree.ancestorsByAccountId.get("rent")).toEqual(
      nodes.slice(2, 5).map((node) => node.value),
    );
    expect(
      filterLedgerAccountNode("Ausgaben / Wohnen / Wohnung / Miete", nodes[5]!),
    ).toBe(true);
    expect(filterLedgerAccountNode("rent", nodes[5]!)).toBe(true);
  });

  it.each([null, 1])(
    "uses stored sibling names before translation for tied positions (%s)",
    (sortOrder) => {
      const food = {
        id: "food",
        name: "Food",
        nameTranslations: { de: "Lebensmittel" },
      };
      const gifts = {
        id: "gifts",
        name: "Gifts",
        nameTranslations: { de: "Geschenke" },
      };
      const siblings = [gifts, food];
      const tree = buildLedgerCategorySwitcherData({
        income: "Einnahmen",
        expenses: "Ausgaben",
        names: bookNames(
          {
            languages: ["en", "de"],
            groups: siblings.map((item) => ({ ...item, parentGroupId: null })),
            accounts: siblings.map((item) => ({
              ...item,
              id: "item-" + item.id,
              groupId: "food",
            })),
          },
          "de",
        ),
        accounts: [
          ...siblings.map((item) => ({
            ...category("item-" + item.id, "EXPENSE"),
            name: item.name,
            sortOrder,
            groupPathOrder: [{ id: "food", sortOrder }],
            groupPathSegments: ["Food"],
          })),
          {
            ...category("other", "EXPENSE"),
            groupPathOrder: [{ id: "gifts", sortOrder }],
            groupPathSegments: ["Gifts"],
          },
        ],
      });
      const groups = tree.data[0]!.children!;
      const expected = ["Lebensmittel", "Geschenke"];
      expect(groups.map((node) => node.label)).toEqual(expected);
      expect(groups[0]!.children!.map((node) => node.label)).toEqual(expected);
    },
  );

  it("counts hidden matches and marks only archived categories and their archived groups", () => {
    const tree = buildLedgerCategorySwitcherData({
      income: "Income",
      expenses: "Expenses",
      names: bookNames(
        {
          languages: ["en"],
          groups: [
            group("Work"),
            group("Former", { parentGroupId: "Work", isActive: false }),
          ],
          accounts: [],
        },
        "en",
      ),
      accounts: [
        {
          ...category("Bonus", "INCOME"),
          isActive: false,
          groupPathOrder: [
            { id: "Work", sortOrder: 0 },
            { id: "Former", sortOrder: 0 },
          ],
          groupPathSegments: ["Work", "Former"],
        },
        { ...category("Rent", "EXPENSE"), isActive: false },
      ],
    });
    expect(filterLedgerAccounts(tree, "", false)).toEqual({
      data: [],
      archivedMatchCount: 2,
    });
    const query = "Work / Former";
    expect(filterLedgerAccounts(tree, query, false)).toEqual({
      data: [],
      archivedMatchCount: 1,
    });
    const shown = filterLedgerAccounts(tree, query, true);
    expect(shown.archivedMatchCount).toBe(1);
    expect(
      flatten(shown.data).map((node) => [node.label, node.nodeProps?.archived]),
    ).toEqual([
      ["Income", false],
      ["Work", false],
      ["Former", true],
      ["Bonus", true],
    ]);
  });

  it("ignores archived financial and system ledgers when offering archived categories", () => {
    const tree = buildLedgerCategorySwitcherData({
      income: "Income",
      expenses: "Expenses",
      accounts: [
        {
          ...category("Bank", "INCOME"),
          type: AccountType.BALANCE,
          isActive: false,
        },
        { ...category("opening", "OPENING_BALANCES"), isActive: false },
        { ...category("gain", "GAIN_LOSS"), isActive: false },
      ],
    });
    expect(tree.data).toEqual([]);
    expect(tree.archivedAccountIds.size).toBe(0);
  });
});

describe("ledger account switcher data", () => {
  it("uses IDs to distinguish duplicate group names and treats slashes literally", () => {
    const tree = buildLedgerAccountSwitcherData({
      groups: [
        group("left", { name: "Bank / Cash" }),
        group("right", { name: "Bank / Cash" }),
      ],
      accounts: [
        account("a", { name: "Checking", groupId: "left" }),
        account("b", { name: "Checking", groupId: "right" }),
      ],
    });
    expect(tree.data.map((node) => node.value)).toEqual([
      "group:left",
      "group:right",
    ]);
    expect(
      tree.data.map((node) => node.children?.map((child) => child.value)),
    ).toEqual([["a"], ["b"]]);
    expect(tree.ancestorsByAccountId.get("a")).toEqual(["group:left"]);
    expect(flatten(tree.data)).toHaveLength(4);
    expect(
      filterLedgerAccountNode(
        "  BANK / CASH / checking  ",
        tree.data[0]!.children![0]!,
      ),
    ).toBe(true);
    expect(
      filterLedgerAccountNode("savings", tree.data[0]!.children![0]!),
    ).toBe(false);
  });

  it("preserves mixed account/group sibling ordering with name and null-order fallbacks", () => {
    const tree = buildLedgerAccountSwitcherData({
      groups: [
        group("group", { name: "First Group", sortOrder: 0 }),
        group("empty", { name: "Z Empty" }),
      ],
      accounts: [
        account("child", { groupId: "group" }),
        account("z", { name: "Zebra", sortOrder: 1 }),
        account("a", { name: "Alpha", sortOrder: 1 }),
        account("null", { name: "Unordered" }),
      ],
    });
    expect(tree.data.map((node) => node.value)).toEqual([
      "group:group",
      "a",
      "z",
      "null",
    ]);
    expect(tree.data[0]!.children?.map((node) => node.value)).toEqual([
      "child",
    ]);
    expect(tree.accountIds).toEqual(new Set(["child", "z", "a", "null"]));
  });

  it("prunes hidden branches and counts matching archived accounts across the full hierarchy", () => {
    const tree = buildLedgerAccountSwitcherData({
      groups: [
        group("bank"),
        group("current", { parentGroupId: "bank" }),
        group("old", { parentGroupId: "bank", isActive: false }),
        group("nested", { parentGroupId: "old", isActive: false }),
        group("empty"),
        group("active-archived-only", { parentGroupId: "bank" }),
      ],
      accounts: [
        account("active", { groupId: "current" }),
        account("archived", { groupId: "bank", isActive: false }),
        account("nested-archived", { groupId: "nested", isActive: false }),
        account("root-archived", { isActive: false }),
        account("archived-only-child", {
          groupId: "active-archived-only",
          isActive: false,
        }),
      ],
    });
    const hidden = filterLedgerAccounts(tree, "", false);
    expect(hidden.archivedMatchCount).toBe(4);
    expect(flatten(hidden.data).map((node) => node.value)).toEqual([
      "group:bank",
      "group:current",
      "active",
    ]);
    expect(tree.ancestorsByAccountId.get("nested-archived")).toEqual([
      "group:bank",
      "group:old",
      "group:nested",
    ]);
    const query = " BANK / old ";
    expect(filterLedgerAccounts(tree, query, false)).toEqual({
      data: [],
      archivedMatchCount: 1,
    });
    const shown = filterLedgerAccounts(tree, query, true);
    expect(shown.archivedMatchCount).toBe(1);
    expect(
      flatten(shown.data).map((node) => [node.value, node.nodeProps?.archived]),
    ).toEqual([
      ["group:bank", false],
      ["group:old", true],
      ["group:nested", true],
      ["nested-archived", true],
    ]);
    expect(filterLedgerAccounts(tree, "bank", true).archivedMatchCount).toBe(3);
    expect(
      filterLedgerAccounts(tree, "current", false).archivedMatchCount,
    ).toBe(0);
  });

  it("can reveal an archived ledger even without any active accounts", () => {
    const tree = buildLedgerAccountSwitcherData({
      groups: [group("bank"), group("empty")],
      accounts: [account("archived", { groupId: "bank", isActive: false })],
    });
    expect(filterLedgerAccounts(tree, "", false).data).toEqual([]);
    expect(tree.accountIds.has("archived")).toBe(true);
    expect(tree.archivedAccountIds.has("archived")).toBe(true);
    expect(
      flatten(filterLedgerAccounts(tree, "", true).data).map(
        (node) => node.value,
      ),
    ).toEqual(["group:bank", "archived"]);
  });

  it("excludes category/system accounts and supports empty and ungrouped account trees", () => {
    const tree = buildLedgerAccountSwitcherData({
      groups: [],
      accounts: [
        account("financial"),
        account("category", { type: AccountType.EQUITY, isActive: false }),
        account("system", { type: AccountType.EQUITY }),
      ],
    });
    expect(tree.data.map((node) => node.value)).toEqual(["financial"]);
    expect(tree.ancestorsByAccountId.get("financial")).toEqual([]);
    expect(tree.accountIds).toEqual(new Set(["financial"]));
    expect(tree.archivedAccountIds.size).toBe(0);
    expect(
      buildLedgerAccountSwitcherData({ groups: [], accounts: [] }).data,
    ).toEqual([]);
  });
});
