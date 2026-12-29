import { describe, expect, test } from "vitest";
import { filterTreeData } from "@mantine/core";
import { AccountType, Unit } from "@/.prisma-client/enums";
import { bookNames } from "@/shared/accounts/book-names";
import { getRebookTargets } from "@/shared/transactions/rebook-targets";
import {
  ACCOUNT_TREE_GROUP_VALUE_PREFIX,
  buildAccountTreeData,
  filterAccountTreeNode,
  getAccountTreeSearchLabel,
  isAccountTreeSelectableValue,
  localizeAccountTreeOption,
} from "./account-tree-select";

describe("buildAccountTreeData", () => {
  test("preserves group positions and searchable aliases when displaying translated names", () => {
    const names = bookNames(
      {
        languages: ["de"],
        groups: [
          {
            id: "bank",
            parentGroupId: null,
            name: "Bank",
            nameTranslations: { de: "Konten" },
          },
        ],
        accounts: [
          {
            id: "cash",
            groupId: null,
            name: "Cash",
            nameTranslations: { de: "Bargeld" },
          },
          {
            id: "checking",
            groupId: "bank",
            name: "Checking",
            nameTranslations: { de: "Girokonto" },
          },
        ],
      },
      "de",
    );
    const root = { id: "Konten", sortOrder: null };
    const tree = buildAccountTreeData([
      localizeAccountTreeOption(
        {
          value: "cash",
          label: "Cash",
          sortOrder: 2,
          treePath: ["Konten"],
          treeGroups: [root],
        },
        names,
      ),
      localizeAccountTreeOption(
        {
          value: "checking",
          label: "Checking",
          sortOrder: 3,
          treePath: ["Konten", "Bank"],
          treeGroups: [root, { id: "bank", sortOrder: 1 }],
        },
        names,
      ),
    ]);
    expect(tree[0].children?.map((node) => node.label)).toEqual([
      "Konten",
      "Bargeld",
    ]);
    const matches = filterTreeData(tree, "Checking", filterAccountTreeNode);
    expect(matches[0].children?.[0].children?.[0].label).toBe("Girokonto");
  });

  test("orders accounts and groups together at each level while preserving generated headings", () => {
    const root = { id: "Accounts", sortOrder: null };
    const bank = {
      treePath: ["Accounts", "Bank"],
      treeGroups: [root, { id: "bank", sortOrder: 2 }],
    };
    const tree = buildAccountTreeData([
      { value: "salary", label: "Salary", treePath: ["Income"] },
      { value: "cash", label: "Cash", treePath: ["Accounts"], sortOrder: null },
      { ...bank, value: "home", label: "Home", sortOrder: 3 },
      { ...bank, value: "travel", label: "Travel", sortOrder: 0 },
      { ...bank, value: "daily", label: "Daily", sortOrder: 3 },
      {
        value: "wallet",
        label: "Wallet",
        treePath: ["Accounts"],
        sortOrder: 1,
      },
    ]);

    expect(tree.map((node) => node.label)).toEqual(["Income", "Accounts"]);
    const accounts = tree[1].children!;
    expect(accounts.map((node) => node.label)).toEqual([
      "Wallet",
      "Bank",
      "Cash",
    ]);
    expect(accounts[1].children?.map((node) => node.label)).toEqual([
      "Travel",
      "Daily",
      "Home",
    ]);
  });

  test("keeps saved order when searching eligible rebooking targets", () => {
    const unit = {
      unit: Unit.CURRENCY,
      currency: "CHF",
      cryptocurrency: null,
      symbol: null,
      tradeCurrency: null,
    };
    const { rebookTargetAccountOptions } = getRebookTargets({
      bookings: [{ ...unit, bookingValue: 10 }],
      currentAccountId: "Source",
      accountOptions: [
        "Travel Savings",
        "Source",
        "Checking",
        "Home Savings",
      ].map((label, sortOrder) => ({
        ...unit,
        type: AccountType.BALANCE,
        value: label,
        label,
        sortOrder,
        treePath: ["Accounts"],
      })),
    });
    const tree = buildAccountTreeData(rebookTargetAccountOptions);
    const matches = filterTreeData(tree, " SAVINGS ", filterAccountTreeNode);
    expect(matches[0].children?.map((node) => node.label)).toEqual([
      "Travel Savings",
      "Home Savings",
    ]);
    expect(tree[0].children?.map((node) => node.label)).toEqual([
      "Travel Savings",
      "Checking",
      "Home Savings",
    ]);
  });

  test("groups accounts under type and group path", () => {
    const treeData = buildAccountTreeData([
      {
        value: "account-checking",
        label: "Checking",
        treePath: ["Asset", "Cash"],
      },
      {
        value: "account-savings",
        label: "Savings",
        treePath: ["Asset"],
      },
    ]);

    expect(treeData).toEqual([
      {
        value: `${ACCOUNT_TREE_GROUP_VALUE_PREFIX}Asset`,
        label: "Asset",
        nodeProps: { searchLabel: "Asset" },
        children: [
          {
            value: `${ACCOUNT_TREE_GROUP_VALUE_PREFIX}Asset/Cash`,
            label: "Cash",
            nodeProps: { searchLabel: "Asset / Cash" },
            children: [
              {
                value: "account-checking",
                label: "Checking",
                nodeProps: { searchLabel: "Asset / Cash / Checking" },
              },
            ],
          },
          {
            value: "account-savings",
            label: "Savings",
            nodeProps: { searchLabel: "Asset / Savings" },
          },
        ],
      },
    ]);
  });

  test("uses account ids only for selectable account leaves", () => {
    const options = [
      {
        value: "account-checking",
        label: "Checking",
        treePath: ["Asset", "Cash"],
      },
    ];
    const treeData = buildAccountTreeData(options);

    expect(isAccountTreeSelectableValue("account-checking", options)).toBe(
      true,
    );
    expect(
      isAccountTreeSelectableValue(treeData[0]?.value ?? null, options),
    ).toBe(false);
  });

  test("uses stable synthetic group values that cannot collide with account ids", () => {
    const treeData = buildAccountTreeData([
      {
        value: "account-checking",
        label: "Checking",
        treePath: ["Asset", "Cash & Bank"],
      },
    ]);

    expect(treeData[0]?.value).toBe(`${ACCOUNT_TREE_GROUP_VALUE_PREFIX}Asset`);
    expect(treeData[0]?.children?.[0]?.value).toBe(
      `${ACCOUNT_TREE_GROUP_VALUE_PREFIX}Asset/Cash%20%26%20Bank`,
    );
    expect(treeData[0]?.children?.[0]?.value).not.toBe("account-checking");
  });

  test("uses saved positions for accounts without a heading", () => {
    const tree = buildAccountTreeData([
      { value: "cash", label: "Cash", sortOrder: 2 },
      { value: "savings", label: "Savings", sortOrder: 1 },
    ]);
    expect(tree.map((node) => node.value)).toEqual(["savings", "cash"]);
  });

  test("keeps options without hierarchy as root account leaves", () => {
    const treeData = buildAccountTreeData([
      { value: "account-savings", label: "Savings (CHF)" },
      { value: "account-cash", label: "Cash (CHF)" },
    ]);

    expect(treeData).toEqual([
      {
        value: "account-savings",
        label: "Savings (CHF)",
        nodeProps: { searchLabel: "Savings (CHF)" },
      },
      {
        value: "account-cash",
        label: "Cash (CHF)",
        nodeProps: { searchLabel: "Cash (CHF)" },
      },
    ]);
  });

  test("returns the full search label from node props", () => {
    const treeData = buildAccountTreeData([
      {
        value: "account-checking",
        label: "Checking",
        treePath: ["Asset", "Cash"],
      },
    ]);

    const accountNode = treeData[0]?.children?.[0]?.children?.[0];

    expect(accountNode).toBeDefined();
    expect(accountNode ? getAccountTreeSearchLabel(accountNode) : null).toBe(
      "Asset / Cash / Checking",
    );
  });
});
