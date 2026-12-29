import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../../.prisma-client/enums";

const createServerFn = vi.hoisted(() =>
  vi.fn(() => {
    let validate: ((data: unknown) => unknown) | undefined;
    const chain = {
      validator: vi.fn((validator: (data: unknown) => unknown) => {
        validate = validator;
        return chain;
      }),
      handler: vi.fn((handler: ({ data }: { data: unknown }) => unknown) => {
        return async ({ data }: { data: unknown }) => {
          const validatedData = validate ? validate(data) : data;
          return handler({ data: validatedData });
        };
      }),
    };
    return chain;
  }),
);

const ensureAuthorizedForAccountBookId = vi.hoisted(() => vi.fn());
const getCurrencyExchangeRate = vi.hoisted(() => vi.fn());
const getCryptocurrencyToCurrencyExchangeRate = vi.hoisted(() => vi.fn());
const getSecurityToCurrencyExchangeRate = vi.hoisted(() => vi.fn());

const prisma = vi.hoisted(() => ({
  $transaction: vi.fn(),
  $executeRaw: vi.fn(),
  account: {
    findMany: vi.fn(),
    groupBy: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
  },
  accountGroup: {
    findMany: vi.fn(),
    groupBy: vi.fn(),
  },
  booking: {
    groupBy: vi.fn(),
    aggregate: vi.fn(),
    count: vi.fn(),
  },
  accountBook: {
    findUniqueOrThrow: vi.fn(),
  },
}));

vi.mock("../../prisma.server", () => ({
  prisma,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn,
}));

vi.mock("../../account-books/functions.server", () => ({
  ensureAuthorizedForAccountBookId,
}));

vi.mock("../valuation/rate-lookups.server", () => ({
  getCurrencyExchangeRate,
  getCryptocurrencyToCurrencyExchangeRate,
  getSecurityToCurrencyExchangeRate,
}));

import {
  getBookNames,
  getActiveAccountBookUnitUsage,
  getAccountNavigationGroups,
  getAccountsPageData,
  getAccountTreeData,
  getLedgerAccountActionData,
  getGainLossEquityAccountId,
} from "./accounts-queries";

describe("getBookNames", () => {
  beforeEach(() => vi.clearAllMocks());
  it("checks membership before loading a book's names", async () => {
    ensureAuthorizedForAccountBookId.mockRejectedValueOnce(
      new Error("Forbidden"),
    );
    await expect(
      getBookNames({ data: { accountBookId: "other" } }),
    ).rejects.toThrow("Forbidden");
    expect(prisma.account.findMany).not.toHaveBeenCalled();
    expect(prisma.accountGroup.findMany).not.toHaveBeenCalled();
  });
  it("keeps saved positions when untranslated names and paths are omitted", async () => {
    prisma.account.findMany.mockResolvedValueOnce([
      {
        id: "a",
        name: "Bank",
        groupId: null,
        nameTranslations: {},
        sortOrder: 0,
      },
      {
        id: "b",
        name: "Cash",
        groupId: null,
        nameTranslations: {},
        sortOrder: null,
      },
    ]);
    prisma.accountGroup.findMany.mockResolvedValueOnce([
      {
        id: "g",
        name: "Cards",
        sortOrder: 2,
        parentGroupId: null,
        isActive: true,
        nameTranslations: {},
      },
    ]);
    const names = await getBookNames({ data: { accountBookId: "book" } });
    expect(names).toMatchObject({ accounts: [], groups: [] });
    expect(names.hierarchyOrder).toEqual({ "account:a": 0, "group:g": 2 });
  });
  it("keeps archived group paths even without translations", async () => {
    const account = {
      id: "a",
      name: "Travel",
      groupId: "g",
      nameTranslations: {},
    };
    const group = {
      id: "g",
      name: "Cards",
      parentGroupId: null,
      isActive: false,
      nameTranslations: {},
    };
    prisma.account.findMany.mockResolvedValueOnce([account]);
    prisma.accountGroup.findMany.mockResolvedValueOnce([group]);
    await expect(
      getBookNames({ data: { accountBookId: "book" } }),
    ).resolves.toMatchObject({
      accounts: [account],
      groups: [group],
    });
  });
  it("includes archived entries and does not request balances or statement formats", async () => {
    const account = {
      id: "a",
      name: "Miete",
      groupId: "g",
      nameTranslations: { es: "Alquiler" },
    };
    const group = {
      id: "g",
      name: "Wohnen",
      parentGroupId: null,
      isActive: false,
      nameTranslations: {},
    };
    prisma.account.findMany.mockResolvedValueOnce([
      { ...account, sortOrder: 3 },
    ]);
    prisma.accountGroup.findMany.mockResolvedValueOnce([
      { ...group, sortOrder: 1 },
    ]);
    await expect(
      getBookNames({ data: { accountBookId: "book" } }),
    ).resolves.toMatchObject({
      accounts: [account],
      groups: [group],
      hierarchyOrder: { "account:a": 3, "group:g": 1 },
    });
    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledWith("book");
    const fields = {
      name: true,
      id: true,
      nameTranslations: true,
      sortOrder: true,
    };
    expect(prisma.account.findMany).toHaveBeenCalledWith({
      where: { accountBookId: "book" },
      select: { ...fields, groupId: true },
    });
    expect(prisma.accountGroup.findMany).toHaveBeenCalledWith({
      where: { accountBookId: "book" },
      select: { ...fields, parentGroupId: true, isActive: true },
    });
  });
});

describe("getAccountNavigationGroups", () => {
  beforeEach(() => vi.clearAllMocks());

  it("authorizes and loads all financial group metadata without balances", async () => {
    const groups = [
      {
        id: "group",
        name: "Bank",
        parentGroupId: null,
        isActive: false,
        sortOrder: 2,
      },
    ];
    prisma.accountGroup.findMany.mockResolvedValue(groups);
    await expect(
      getAccountNavigationGroups({ data: { accountBookId: "book-1" } }),
    ).resolves.toEqual(groups);
    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledWith("book-1");
    expect(prisma.accountGroup.findMany).toHaveBeenCalledExactlyOnceWith({
      where: { accountBookId: "book-1", type: AccountType.BALANCE },
      select: {
        id: true,
        name: true,
        parentGroupId: true,
        isActive: true,
        sortOrder: true,
      },
    });
    expect(prisma.account.findMany).not.toHaveBeenCalled();
    expect(prisma.booking.groupBy).not.toHaveBeenCalled();
  });

  it("does not query metadata when authorization fails", async () => {
    ensureAuthorizedForAccountBookId.mockRejectedValueOnce(
      new Error("Forbidden"),
    );
    await expect(
      getAccountNavigationGroups({ data: { accountBookId: "other-book" } }),
    ).rejects.toThrow("Forbidden");
    expect(prisma.accountGroup.findMany).not.toHaveBeenCalled();
  });
});

describe("getAccountTreeData", () => {
  const statementImportCsvFormat = {
    hasHeader: true,
    delimitersToGuess: [","],
    columns: ["date", "amount", "description"],
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-02-10T12:00:00.000Z"));
    vi.clearAllMocks();

    prisma.account.findMany.mockResolvedValue([]);
    prisma.account.groupBy.mockResolvedValue([]);
    prisma.account.findFirst.mockResolvedValue(null);
    prisma.account.findUnique.mockResolvedValue(null);
    prisma.accountGroup.findMany.mockResolvedValue([]);
    prisma.accountGroup.groupBy.mockResolvedValue([]);
    prisma.booking.groupBy.mockResolvedValue([]);
    prisma.booking.aggregate.mockResolvedValue({ _sum: { value: null } });
    prisma.booking.count.mockResolvedValue(0);
    prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
      referenceCurrency: "CHF",
      startDate: new Date("2026-01-08T00:00:00.000Z"),
    });

    getCurrencyExchangeRate.mockResolvedValue(1);
    getCryptocurrencyToCurrencyExchangeRate.mockResolvedValue(null);
    getSecurityToCurrencyExchangeRate.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("filters both account and group queries to the persisted balance type", async () => {
    await getAccountTreeData({
      data: { accountBookId: "book-1", type: "BALANCE", accountState: "all" },
    });
    expect(prisma.account.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          type: "BALANCE",
        }),
      }),
    );
    expect(prisma.accountGroup.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          type: "BALANCE",
        }),
      }),
    );
  });

  it("returns null reference balances and unavailable actions when those features are disabled", async () => {
    prisma.account.findMany.mockResolvedValue([
      {
        id: "asset-1",
        name: "Asset One",
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
        unit: Unit.CURRENCY,
        currency: "CHF",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
        statementImportCsvFormat,
        groupId: "group-1",
        isActive: true,
        sortOrder: 1,
      },
      {
        id: "liability-1",
        name: "Liability One",
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
        unit: Unit.CURRENCY,
        currency: "CHF",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
        groupId: null,
        isActive: true,
        sortOrder: 2,
      },
    ]);
    prisma.accountGroup.findMany.mockResolvedValue([
      {
        id: "group-1",
        name: "Assets",
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
        parentGroupId: null,
        isActive: true,
        sortOrder: 0,
      },
    ]);
    prisma.booking.groupBy
      .mockResolvedValueOnce([
        { accountId: "asset-1", _sum: { value: 10 } },
        { accountId: "liability-1", _sum: { value: 5 } },
      ])
      .mockResolvedValueOnce([
        { accountId: "asset-1", _sum: { value: 10 } },
        { accountId: "liability-1", _sum: { value: 5 } },
      ])
      .mockResolvedValueOnce([
        { accountId: "asset-1", _sum: { value: 8 } },
        { accountId: "liability-1", _sum: { value: 2 } },
      ]);

    const result = await getAccountTreeData({
      data: {
        accountBookId: "book-1",
        accountState: "active",
        includeReferenceBalances: false,
        includeActionAvailability: false,
      },
    });

    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledWith("book-1");
    expect(getCurrencyExchangeRate).not.toHaveBeenCalled();
    expect(prisma.booking.groupBy).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({
          date: { lt: new Date("2026-02-11T00:00:00.000Z") },
        }),
      }),
    );

    const assetRow = result.rows.find((row) => row.id === "asset-1");
    const liabilityRow = result.rows.find((row) => row.id === "liability-1");
    const groupRow = result.rows.find((row) => row.id === "group-1");

    expect(assetRow).toMatchObject({
      balance: 10,
      balanceInReferenceCurrency: null,
      openingBalance: 8,
      statementImportCsvFormat,
      deletable: false,
      deleteDisabledReason: "Action availability not requested",
      archivable: false,
      archiveDisabledReason: "Action availability not requested",
      unarchivable: false,
      unarchiveDisabledReason: "Action availability not requested",
    });
    expect(liabilityRow).toMatchObject({
      balance: 5,
      balanceInReferenceCurrency: null,
      openingBalance: 2,
    });
    expect(groupRow).toMatchObject({
      nodeType: "accountGroup",
      deletable: false,
      archivable: false,
      unarchivable: false,
    });
  });

  it("builds inactive hierarchy rows with action-availability constraints", async () => {
    prisma.account.findMany.mockResolvedValue([
      {
        id: "asset-archived",
        name: "Archived Asset",
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
        unit: Unit.CURRENCY,
        currency: "CHF",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
        groupId: "group-child",
        isActive: false,
        sortOrder: 1,
      },
    ]);
    prisma.accountGroup.findMany.mockResolvedValue([
      {
        id: "group-root",
        name: "Root",
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
        parentGroupId: null,
        isActive: true,
        sortOrder: 0,
      },
      {
        id: "group-child",
        name: "Child",
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
        parentGroupId: "group-root",
        isActive: false,
        sortOrder: 1,
      },
    ]);
    prisma.booking.groupBy
      .mockResolvedValueOnce([{ accountId: "asset-archived", _count: 1 }])
      .mockResolvedValueOnce([
        { accountId: "asset-archived", _sum: { value: 5 } },
      ])
      .mockResolvedValueOnce([
        { accountId: "asset-archived", _sum: { value: 5 } },
      ])
      .mockResolvedValueOnce([
        { accountId: "asset-archived", _sum: { value: 2 } },
      ]);
    prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
      referenceCurrency: "CHF",
      startDate: new Date("2026-01-08T00:00:00.000Z"),
    });
    prisma.account.groupBy
      .mockResolvedValueOnce([{ groupId: "group-child", _count: 1 }])
      .mockResolvedValueOnce([]);
    prisma.accountGroup.groupBy
      .mockResolvedValueOnce([{ parentGroupId: "group-root", _count: 1 }])
      .mockResolvedValueOnce([]);

    const result = await getAccountTreeData({
      data: {
        accountBookId: "book-2",
        accountState: "inactive",
      },
    });

    const accountRow = result.rows.find((row) => row.id === "asset-archived");
    const rootGroupRow = result.rows.find((row) => row.id === "group-root");
    const childGroupRow = result.rows.find((row) => row.id === "group-child");

    expect(accountRow).toMatchObject({
      isActive: false,
      balance: 5,
      openingBalance: 2,
      deletable: false,
      deleteDisabledReason: "Cannot delete account because it has bookings",
      archivable: false,
      archiveDisabledReason: "Account is already archived",
      unarchivable: false,
      unarchiveDisabledReason:
        "Cannot unarchive account because its parent group is archived",
    });
    expect(rootGroupRow).toMatchObject({
      isActive: true,
      deletable: false,
      deleteDisabledReason:
        "Cannot delete group because it contains sub-groups",
    });
    expect(childGroupRow).toMatchObject({
      isActive: false,
      archivable: false,
      archiveDisabledReason: "Group is already archived",
      unarchivable: true,
      unarchiveDisabledReason: undefined,
    });

    expect(result.rows.map((row) => row.id)).toEqual(
      expect.arrayContaining(["group-root", "group-child", "asset-archived"]),
    );
  });

  it("keeps future bookings out of current balances while preserving action constraints", async () => {
    prisma.account.findMany.mockResolvedValue([
      {
        id: "asset-scheduled",
        name: "Scheduled Asset",
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
        unit: Unit.CURRENCY,
        currency: "CHF",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
        groupId: null,
        isActive: true,
        sortOrder: 1,
      },
    ]);
    prisma.booking.groupBy
      .mockResolvedValueOnce([{ accountId: "asset-scheduled", _count: 1 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { accountId: "asset-scheduled", _sum: { value: 25 } },
      ])
      .mockResolvedValueOnce([]);

    const result = await getAccountTreeData({
      data: {
        accountBookId: "book-scheduled",
        accountState: "active",
      },
    });

    expect(result.rows).toEqual([
      expect.objectContaining({
        id: "asset-scheduled",
        balance: 0,
        deletable: false,
        deleteDisabledReason: "Cannot delete account because it has bookings",
        archivable: false,
        archiveDisabledReason:
          "Cannot archive account because its current or scheduled balance is not 0",
      }),
    ]);
  });
});

describe("getLedgerAccountActionData", () => {
  const statementImportCsvFormat = {
    hasHeader: true,
    delimitersToGuess: [","],
    columns: ["date", "amount", "description"],
  };

  beforeEach(() => {
    vi.clearAllMocks();

    prisma.account.findUnique.mockResolvedValue({
      id: "asset-1",
      name: "Asset One",
      type: AccountType.BALANCE,
      equityAccountSubtype: null,
      unit: Unit.CURRENCY,
      currency: "CHF",
      cryptocurrency: null,
      symbol: null,
      tradeCurrency: null,
      statementImportCsvFormat,
      groupId: "group-1",
      isActive: true,
      sortOrder: 1,
    });
    prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
      startDate: new Date("2026-01-08T00:00:00.000Z"),
    });
    prisma.booking.aggregate
      .mockResolvedValueOnce({ _sum: { value: 10 } })
      .mockResolvedValueOnce({ _sum: { value: 10 }, _count: { _all: 1 } })
      .mockResolvedValueOnce({ _sum: { value: 8 } });
    prisma.accountGroup.findMany.mockResolvedValue([
      {
        id: "group-1",
        parentGroupId: null,
        isActive: true,
      },
    ]);
  });

  it("preserves statement import CSV format for ledger account edits", async () => {
    const result = await getLedgerAccountActionData({
      data: {
        accountBookId: "book-1",
        accountId: "asset-1",
      },
    });

    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledWith("book-1");
    expect(result).toMatchObject({
      id: "asset-1",
      statementImportCsvFormat,
      openingBalance: 8,
      balance: 10,
    });
  });

  it("returns signed debt and opening balance for liability ledger edits", async () => {
    prisma.account.findUnique.mockResolvedValue({
      id: "liability-1",
      name: "Credit Card",
      type: AccountType.BALANCE,
      equityAccountSubtype: null,
      unit: Unit.CURRENCY,
      currency: "CHF",
      groupId: null,
      isActive: true,
    });
    prisma.booking.aggregate.mockReset();
    prisma.booking.aggregate
      .mockResolvedValueOnce({ _sum: { value: -120 } })
      .mockResolvedValueOnce({ _sum: { value: -120 }, _count: { _all: 1 } })
      .mockResolvedValueOnce({ _sum: { value: -100 } });

    const result = await getLedgerAccountActionData({
      data: { accountBookId: "book-1", accountId: "liability-1" },
    });

    expect(result).toMatchObject({ balance: -120, openingBalance: -100 });
  });
});

describe("getAccountsPageData", () => {
  const group = (
    id: string,
    isActive: boolean,
    parentGroupId: string | null = null,
  ) => ({
    id,
    name: id,
    type: AccountType.BALANCE,
    equityAccountSubtype: null,
    isCashAccount: false,
    parentGroupId,
    isActive,
    sortOrder: 0,
  });
  const account = (id: string, isActive: boolean, groupId: string) => ({
    id,
    name: id,
    type: AccountType.BALANCE,
    equityAccountSubtype: null,
    unit: Unit.CURRENCY,
    currency: "USD",
    cryptocurrency: null,
    symbol: null,
    tradeCurrency: null,
    isCashAccount: false,
    groupId,
    isActive,
    sortOrder: 0,
    statementImportCsvFormat: null,
  });
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation((operation) => operation(prisma));
    prisma.$executeRaw.mockResolvedValue(0);
    prisma.account.findMany.mockResolvedValue([
      account("active", true, "root"),
      account("archived", false, "child"),
    ]);
    prisma.accountGroup.findMany.mockResolvedValue([
      group("root", true),
      group("child", false, "root"),
      group("sibling", true, "root"),
    ]);
    prisma.booking.groupBy.mockResolvedValue([]);
    prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
      referenceCurrency: "CHF",
      startDate: new Date("2026-01-08Z"),
    });
  });

  it.each(["active", "inactive", "all"] as const)(
    "projects %s selectors from one metadata read inside a read-only snapshot",
    async (accountState) => {
      const result = await getAccountsPageData({
        data: { accountBookId: "book-3", accountState },
      });
      expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledTimes(1);
      expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
        isolationLevel: "RepeatableRead",
        timeout: 30_000,
      });
      expect(prisma.$executeRaw).toHaveBeenCalledWith([
        "SET TRANSACTION READ ONLY",
      ]);
      expect(prisma.account.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.accountGroup.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.account.groupBy).not.toHaveBeenCalled();
      expect(prisma.accountGroup.groupBy).not.toHaveBeenCalled();
      expect(result.accountGroups.map((row) => row.value)).toEqual(
        accountState === "inactive" ? ["root", "child"] : ["root", "sibling"],
      );
      expect(
        result.existingNodes
          .filter((row) => row.nodeType === "account")
          .map((row) => row.id),
      ).toEqual(accountState === "inactive" ? ["archived"] : ["active"]);
      expect(result.archivedAccountGroups.map((row) => row.value)).toEqual(
        accountState === "all" ? ["root", "child"] : [],
      );
      expect(result.unitUsage.currencies).toEqual(
        accountState === "inactive" ? ["CHF"] : ["CHF", "USD"],
      );
      expect(
        result.rows
          .filter((row) => row.nodeType === "account")
          .map((row) => row.id)
          .sort(),
      ).toEqual(
        accountState === "all"
          ? ["active", "archived"]
          : accountState === "inactive"
            ? ["archived"]
            : ["active"],
      );
      expect(getCurrencyExchangeRate).not.toHaveBeenCalled();
    },
  );
});

describe("getActiveAccountBookUnitUsage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    prisma.account.findMany.mockResolvedValue([
      {
        isActive: true,
        currency: "USD",
        cryptocurrency: null,
        tradeCurrency: null,
      },
      {
        isActive: true,
        currency: null,
        cryptocurrency: "BTC",
        tradeCurrency: "EUR",
      },
    ]);
    prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
      referenceCurrency: "CHF",
    });
  });

  it("authorizes and returns reference plus active account unit usage", async () => {
    const result = await getActiveAccountBookUnitUsage({
      data: { accountBookId: "book-6" },
    });

    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledTimes(1);
    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledWith("book-6");
    expect(prisma.account.findMany).toHaveBeenCalledWith({
      where: {
        accountBookId: "book-6",
        isActive: true,
      },
      select: {
        isActive: true,
        currency: true,
        cryptocurrency: true,
        tradeCurrency: true,
      },
    });
    expect(result).toEqual({
      currencies: ["CHF", "EUR", "USD"],
      cryptocurrencies: ["BTC"],
    });
  });
});

describe("getGainLossEquityAccountId", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.account.findFirst.mockResolvedValue(null);
  });

  it("authorizes and returns the gain/loss equity account id when present", async () => {
    prisma.account.findFirst.mockResolvedValue({ id: "gain-loss-1" });

    const result = await getGainLossEquityAccountId({
      data: {
        accountBookId: "book-4",
      },
    });

    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledTimes(1);
    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledWith("book-4");
    expect(prisma.account.findFirst).toHaveBeenCalledWith({
      where: {
        accountBookId: "book-4",
        type: AccountType.EQUITY,
        equityAccountSubtype: EquityAccountSubtype.GAIN_LOSS,
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true },
    });
    expect(result).toBe("gain-loss-1");
  });

  it("returns null when no gain/loss equity account exists", async () => {
    prisma.account.findFirst.mockResolvedValue(null);

    const result = await getGainLossEquityAccountId({
      data: {
        accountBookId: "book-5",
      },
    });

    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledTimes(1);
    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledWith("book-5");
    expect(result).toBeNull();
  });
});
