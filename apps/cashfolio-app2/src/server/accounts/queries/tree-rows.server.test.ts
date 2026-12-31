import { toMoney } from "../../../shared/money";
import { describe, expect, test } from "vitest";
import { AccountType, Unit } from "../../../.prisma-client/enums";
import {
  buildAccountRows,
  buildUnifiedAccountTreeRows,
  buildGroupRows,
  filterGroupsForAccountState,
  sortAccountTreeRows,
  type AccountTreeAccount,
  type AccountTreeGroup,
} from "./tree-rows.server";

function createGroupHierarchyMap(groups: AccountTreeGroup[]) {
  return new Map(
    groups.map((group) => [
      group.id,
      {
        id: group.id,
        parentGroupId: group.parentGroupId,
        isActive: group.isActive,
      },
    ]),
  );
}

describe("filterGroupsForAccountState", () => {
  test("keeps inactive groups and their ancestors for inactive mode", () => {
    const groups: AccountTreeGroup[] = [
      {
        id: "root",
        name: "Root",
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
        isCashAccount: false,
        parentGroupId: null,
        isActive: true,
        sortOrder: 0,
      },
      {
        id: "archived-child",
        name: "Archived Child",
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
        isCashAccount: false,
        parentGroupId: "root",
        isActive: false,
        sortOrder: 1,
      },
    ];
    const accounts: AccountTreeAccount[] = [
      {
        id: "account-1",
        name: "Account",
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
        unit: Unit.CURRENCY,
        currency: "CHF",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
        statementImportCsvFormat: null,
        assetClassId: null,
        isCashAccount: false,
        groupId: "archived-child",
        isActive: false,
        sortOrder: 0,
      },
    ];

    const filteredGroups = filterGroupsForAccountState({
      accountState: "inactive",
      accountGroups: groups,
      accounts,
    });

    expect(filteredGroups.map((group) => group.id)).toEqual([
      "root",
      "archived-child",
    ]);
  });
});

describe("buildAccountRows and buildGroupRows", () => {
  test("applies display-balance sign rules and action availability", () => {
    const groups: AccountTreeGroup[] = [
      {
        id: "root",
        name: "Root",
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
        isCashAccount: true,
        parentGroupId: null,
        isActive: true,
        sortOrder: 0,
      },
    ];
    const accounts: AccountTreeAccount[] = [
      {
        id: "asset-1",
        name: "Asset",
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
        unit: Unit.CURRENCY,
        currency: "CHF",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
        statementImportCsvFormat: null,
        assetClassId: null,
        isCashAccount: true,
        groupId: "root",
        isActive: true,
        sortOrder: 1,
      },
      {
        id: "liability-1",
        name: "Liability",
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
        unit: Unit.CURRENCY,
        currency: "EUR",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
        statementImportCsvFormat: null,
        assetClassId: null,
        isCashAccount: false,
        groupId: "root",
        isActive: true,
        sortOrder: 2,
      },
    ];

    const accountRows = buildAccountRows({
      referenceCurrency: "CHF",
      accounts,
      rawBalanceByAccountId: new Map([
        ["asset-1", toMoney(100)],
        ["liability-1", toMoney("25.000000000000000000000000000001")],
      ]),
      allScheduledRawBalanceByAccountId: new Map([
        ["asset-1", toMoney(100)],
        ["liability-1", toMoney(25)],
      ]),
      openingRawBalanceByAccountId: new Map([
        ["asset-1", toMoney(80)],
        ["liability-1", toMoney(-10)],
      ]),
      displayBalanceInReferenceCurrencyByAccountId: new Map([
        ["asset-1", toMoney(100)],
        ["liability-1", toMoney(25)],
      ]),
      bookingCountByAccountId: new Map(),
      groupById: createGroupHierarchyMap(groups),
      includeActionAvailability: false,
    });

    expect(accountRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "asset-1",
          balance: 100,
          exactReferenceBalance: "100",
          balanceInReferenceCurrency: 100,
          openingBalance: 80,
          assetClassId: null,
          isCashAccount: true,
          deletable: false,
          archivable: false,
          unarchivable: false,
        }),
        expect.objectContaining({
          id: "liability-1",
          balance: 25,
          exactBalance: "25.000000000000000000000000000001",
          balanceInReferenceCurrency: 25,
          openingBalance: -10,
          deletable: false,
          archivable: false,
          unarchivable: false,
        }),
      ]),
    );

    const groupRows = buildGroupRows({
      groups,
      groupById: createGroupHierarchyMap(groups),
      includeActionAvailability: false,
      groupsWithChildAccounts: new Set(["root"]),
      groupsWithChildGroups: new Set<string>(),
      groupsWithActiveChildAccounts: new Set(["root"]),
      groupsWithActiveChildGroups: new Set<string>(),
    });

    expect(groupRows).toHaveLength(1);
    expect(groupRows[0]).toMatchObject({
      id: "root",
      nodeType: "accountGroup",
      isCashAccount: true,
      deletable: false,
      archivable: false,
      unarchivable: false,
    });
  });
});

describe("sortAccountTreeRows", () => {
  test("sorts by parent, then sort order, then name", () => {
    const sortedRows = sortAccountTreeRows([
      {
        id: "c",
        nodeType: "account",
        name: "C",
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
        unit: Unit.CURRENCY,
        currency: "CHF",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
        assetClassId: null,
        isCashAccount: false,
        balance: 0,
        balanceInReferenceCurrency: 0,
        openingBalance: 0,
        parentId: "b",
        isActive: true,
        groupId: "b",
        sortOrder: null,
        deletable: false,
        deleteDisabledReason: "x",
        archivable: false,
        archiveDisabledReason: "x",
        unarchivable: false,
        unarchiveDisabledReason: "x",
      },
      {
        id: "a",
        nodeType: "account",
        name: "A",
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
        unit: Unit.CURRENCY,
        currency: "CHF",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
        assetClassId: null,
        isCashAccount: false,
        balance: 0,
        balanceInReferenceCurrency: 0,
        openingBalance: 0,
        parentId: "",
        isActive: true,
        groupId: undefined,
        sortOrder: 2,
        deletable: false,
        deleteDisabledReason: "x",
        archivable: false,
        archiveDisabledReason: "x",
        unarchivable: false,
        unarchiveDisabledReason: "x",
      },
      {
        id: "b",
        nodeType: "account",
        name: "B",
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
        unit: Unit.CURRENCY,
        currency: "CHF",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
        assetClassId: null,
        isCashAccount: false,
        balance: 0,
        balanceInReferenceCurrency: 0,
        openingBalance: 0,
        parentId: "",
        isActive: true,
        groupId: undefined,
        sortOrder: 1,
        deletable: false,
        deleteDisabledReason: "x",
        archivable: false,
        archiveDisabledReason: "x",
        unarchivable: false,
        unarchiveDisabledReason: "x",
      },
    ]);

    expect(sortedRows.map((row) => row.id)).toEqual(["b", "a", "c"]);
  });
});

describe("unified account tree", () => {
  test("preserves real parent metadata and places a mutation-free Archived row last", () => {
    const group: AccountTreeGroup = {
      id: "group",
      name: "Z group",
      type: AccountType.BALANCE,
      equityAccountSubtype: null,
      isCashAccount: false,
      parentGroupId: null,
      isActive: true,
      sortOrder: null,
    };
    const rows = buildGroupRows({
      groups: [
        group,
        {
          ...group,
          id: "archived",
          name: "A archived",
          parentGroupId: "group",
          isActive: false,
        },
        {
          ...group,
          id: "active-child",
          name: "Z active",
          parentGroupId: "group",
        },
      ],
      groupById: createGroupHierarchyMap([group]),
      includeActionAvailability: true,
      groupsWithChildAccounts: new Set(),
      groupsWithChildGroups: new Set(),
      groupsWithActiveChildAccounts: new Set(),
      groupsWithActiveChildGroups: new Set(),
    });
    const before = structuredClone(rows);
    const result = buildUnifiedAccountTreeRows(rows);
    expect(result.find((row) => row.id === "archived")).toMatchObject({
      persistedParentId: "group",
      parentId: "__archived__:group:group",
      groupId: "archived",
    });
    expect(
      result.filter((row) => row.parentId === "group").map((row) => row.id),
    ).toEqual(["active-child", "__archived__:group:group"]);
    expect(result.find((row) => row.isVirtualArchivedGroup)).toMatchObject({
      deletable: false,
      archivable: false,
      unarchivable: false,
      groupId: undefined,
    });
    expect(
      result.find((row) => row.id === "group")?.persistedParentId,
    ).toBeNull();
    expect(rows).toEqual(before);
    expect(buildUnifiedAccountTreeRows([])).toEqual([]);
    expect(
      filterGroupsForAccountState({
        accountState: "all",
        accountGroups: [group],
        accounts: [],
      }),
    ).toEqual([group]);
  });
});
