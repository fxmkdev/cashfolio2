import { beforeEach, afterEach, expect, it, vi } from "vitest";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../../.prisma-client/enums";
import { notFound, rootRouteId } from "@tanstack/react-router";
import { toMoney } from "../../shared/money";
import { getLedgerPageData } from "../ledger";

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  transaction: vi.fn(),
  convert: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate: (data: unknown) => unknown;
    const chain = {
      validator: (validator: typeof validate) => {
        validate = validator;
        return chain;
      },
      handler:
        (handler: ({ data }: { data: unknown }) => unknown) =>
        ({ data }: { data: unknown }) =>
          handler({ data: validate(data) }),
    };
    return chain;
  },
}));

vi.mock("../../prisma.server", () => ({
  prisma: { $transaction: mocks.transaction },
}));
vi.mock("../../account-books/functions.server", () => ({
  ensureAuthorizedForAccountBookId: mocks.authorize,
}));
vi.mock("../valuation/reference-conversion.server", () => ({
  convertBookingValueToReference: mocks.convert,
}));

const data = { accountBookId: "book-1", accountId: "account-1" };
const ledgerAccount = {
  id: data.accountId,
  name: "Checking",
  isActive: true,
  type: AccountType.BALANCE,
  equityAccountSubtype: null,
  unit: Unit.CURRENCY,
  currency: "CHF",
  groupId: "active",
  sortOrder: 2,
  classifications: [],
};
const group = {
  id: "active",
  name: "Bank",
  type: AccountType.BALANCE,
  parentGroupId: null,
  isActive: true,
  sortOrder: 1,
};
const db = {
  $executeRaw: vi.fn(),
  account: { findUnique: vi.fn(), findMany: vi.fn() },
  accountBook: { findUniqueOrThrow: vi.fn() },
  accountGroup: { findMany: vi.fn() },
  booking: { aggregate: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
};

let committed = false;
beforeEach(() => {
  vi.resetAllMocks();
  committed = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-04-02T23:59:59Z"));
  mocks.transaction.mockImplementation(async (read) => {
    const result = await read(db);
    committed = true;
    return result;
  });
  db.account.findUnique.mockResolvedValue(ledgerAccount);
  db.account.findMany.mockResolvedValue([
    ledgerAccount,
    { ...ledgerAccount, id: "other", isActive: false, groupId: "inactive" },
  ]);
  db.accountGroup.findMany.mockResolvedValue([
    group,
    { ...group, id: "inactive", name: "Archived", isActive: false },
  ]);
  db.accountBook.findUniqueOrThrow.mockResolvedValue({
    referenceCurrency: "chf",
    startDate: new Date("2026-01-01Z"),
  });
  db.booking.aggregate.mockResolvedValue({
    _sum: { value: null },
    _count: { _all: 0 },
  });
  db.booking.findMany.mockResolvedValue([]);
  db.booking.findFirst.mockResolvedValue(null);
});
afterEach(() => {
  vi.useRealTimers();
});

it("checks book access once before starting the snapshot", async () => {
  const error = notFound({ routeId: rootRouteId });
  mocks.authorize.mockRejectedValue(error);
  await expect(getLedgerPageData({ data })).rejects.toBe(error);
  expect(mocks.authorize).toHaveBeenCalledExactlyOnceWith(data.accountBookId);
  expect(mocks.transaction).not.toHaveBeenCalled();
});

it("preserves root not-found for a missing account", async () => {
  db.account.findUnique.mockResolvedValue(null);
  await expect(getLedgerPageData({ data })).rejects.toMatchObject({
    isNotFound: true,
    routeId: rootRouteId,
  });
  expect(db.account.findMany).not.toHaveBeenCalled();
});

it.each([true, false])(
  "uses snapshot metadata for the header, editor and navigation (active: %s)",
  async (isActive) => {
    const groupId = isActive ? "active" : "inactive";
    db.account.findUnique.mockResolvedValue({
      ...ledgerAccount,
      groupId,
      isActive,
    });
    const page = await getLedgerPageData({ data });
    expect(mocks.authorize).toHaveBeenCalledExactlyOnceWith(data.accountBookId);
    expect(mocks.transaction).toHaveBeenCalledExactlyOnceWith(
      expect.any(Function),
      { isolationLevel: "RepeatableRead", timeout: 30000 },
    );
    expect(db.$executeRaw).toHaveBeenCalledExactlyOnceWith([
      "SET TRANSACTION READ ONLY",
    ]);
    expect(db.$executeRaw).toHaveBeenCalledBefore(db.account.findUnique);
    expect(page.account.groupPathSegments).toEqual([
      isActive ? "Bank" : "Archived",
    ]);
    expect(page.accountGroups.map((group) => group.value)).toEqual([groupId]);
    expect(page.existingNodes.map((node) => node.id)).toEqual([
      isActive ? data.accountId : "other",
      groupId,
    ]);
    expect(page.navigationGroups.map((group) => group.id)).toEqual([
      "active",
      "inactive",
    ]);
    expect(page.accounts).toHaveLength(2);
    expect(
      page.accounts.find((account) => account.id === data.accountId),
    ).toMatchObject({
      sortOrder: 2,
      groupPathOrder: [{ id: "active", sortOrder: 1 }],
    });
    expect(page.accountTreeRow).toMatchObject({
      groupId,
      isActive,
      deletable: true,
    });
  },
);

it("keeps one UTC cutoff across midnight for actions, bounds and recorded adjustments", async () => {
  db.account.findUnique.mockImplementation(async () => {
    vi.setSystemTime(new Date("2026-04-03T00:00:00Z"));
    return ledgerAccount;
  });
  const page = await getLedgerPageData({ data });
  expect(page.periodBounds.currentDate).toBe("2026-04-02T00:00:00.000Z");
  const lt = new Date("2026-04-03T00:00:00Z");
  expect(db.booking.aggregate).toHaveBeenCalledWith(
    expect.objectContaining({ where: { ...data, date: { lt } } }),
  );
  expect(db.booking.findMany).toHaveBeenLastCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({
        date: { gte: new Date("2026-01-01Z"), lt },
      }),
    }),
  );
});

it("restricts recorded eligibility to the selected historical period end", async () => {
  await getLedgerPageData({ data: { ...data, period: "2026-02" } });
  expect(db.booking.findMany).toHaveBeenLastCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({
        date: { gte: new Date("2026-01-01Z"), lt: new Date("2026-03-01Z") },
      }),
    }),
  );
});

it("uses the closed-month cutoff for both rows and eligibility on future rolling links", async () => {
  await getLedgerPageData({ data: { ...data, period: "12m-2026-08" } });
  const cutoff = new Date("2026-04-01T00:00:00Z");
  expect(db.booking.findMany).toHaveBeenCalledTimes(2);
  for (const [query] of db.booking.findMany.mock.calls)
    expect(query.where.date.lt).toEqual(cutoff);
});

it.each(["5y-2025", "5y-2030"])(
  "bounds %s before rendering a late-created category ledger",
  async (period) => {
    db.accountBook.findUniqueOrThrow.mockResolvedValue({
      startDate: new Date("2023-07-15"),
      referenceCurrency: "CHF",
    });
    db.account.findUnique.mockResolvedValue({
      ...ledgerAccount,
      type: AccountType.EQUITY,
      equityAccountSubtype: EquityAccountSubtype.EXPENSE,
    });
    db.booking.findFirst.mockResolvedValue({ date: new Date("2025-12-31") });
    const page = await getLedgerPageData({ data: { ...data, period } });
    expect(db.booking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          ...data,
          date: { gte: new Date("2024-01-01"), lt: new Date("2026-01-01") },
        },
      }),
    );
    expect(db.booking.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ...data, date: { lt: new Date("2024-01-01") } },
      }),
    );
    expect(page.periodBounds.minBookingDate).toBe("2023-07-15T00:00:00.000Z");
  },
);

it("converts equity values only after commit and ignores client-supplied flags", async () => {
  db.account.findUnique.mockResolvedValue({
    ...ledgerAccount,
    type: AccountType.EQUITY,
    equityAccountSubtype: EquityAccountSubtype.INCOME,
  });
  db.booking.findMany.mockResolvedValue([
    {
      id: "b",
      date: new Date("2026-01-02Z"),
      unit: "CURRENCY",
      currency: "USD",
      value: toMoney(-10),
      transaction: { bookings: [], description: "Sale" },
    },
  ]);
  mocks.convert.mockImplementation(async () => {
    expect(committed).toBe(true);
    return toMoney(-9);
  });
  const request = {
    ...data,
    period: "2026-01",
    accountType: "BALANCE",
    includeReferenceValues: false,
  };
  const page = await getLedgerPageData({ data: request });
  expect(mocks.convert).toHaveBeenCalledTimes(1);
  expect(page.rows[0].balance).toBe(9);
  expect(db.booking.findFirst).toHaveBeenCalledTimes(1);
});

it("ignores the period for opening balances", async () => {
  db.account.findUnique.mockResolvedValue({
    ...ledgerAccount,
    type: AccountType.EQUITY,
    equityAccountSubtype: EquityAccountSubtype.OPENING_BALANCES,
  });
  await getLedgerPageData({ data: { ...data, period: "2026-02" } });
  expect(db.booking.findMany).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ where: data }),
  );
  expect(mocks.convert).not.toHaveBeenCalled();
});

it.each([
  { name: "reference-currency asset", account: {}, showGainLoss: false },
  {
    name: "reference-currency liability",
    account: { type: AccountType.BALANCE },
    showGainLoss: false,
  },
  {
    name: "case-insensitive reference-currency match",
    account: { currency: "chf" },
    showGainLoss: false,
  },
  {
    name: "foreign-currency asset",
    account: { currency: "USD" },
    showGainLoss: true,
  },
  {
    name: "foreign-currency liability",
    account: { type: AccountType.BALANCE, currency: "EUR" },
    showGainLoss: true,
  },
  {
    name: "cryptocurrency",
    account: {
      unit: Unit.CRYPTOCURRENCY,
      currency: null,
      cryptocurrency: "BTC",
    },
    showGainLoss: true,
  },
  {
    name: "security traded in reference currency",
    account: {
      unit: Unit.SECURITY,
      currency: null,
      symbol: "AAPL",
      tradeCurrency: "CHF",
    },
    showGainLoss: true,
  },
  {
    name: "equity income",
    account: {
      type: AccountType.EQUITY,
      equityAccountSubtype: EquityAccountSubtype.INCOME,
      currency: null,
      unit: null,
    },
    showGainLoss: false,
  },
  {
    name: "equity expenses",
    account: {
      type: AccountType.EQUITY,
      equityAccountSubtype: EquityAccountSubtype.EXPENSE,
      currency: null,
      unit: null,
    },
    showGainLoss: false,
  },
  {
    name: "opening balances",
    account: {
      type: AccountType.EQUITY,
      equityAccountSubtype: EquityAccountSubtype.OPENING_BALANCES,
      currency: null,
      unit: null,
    },
    showGainLoss: false,
  },
  {
    name: "archived foreign-currency account",
    account: { isActive: false, currency: "USD" },
    showGainLoss: true,
  },
  {
    name: "archived reference-currency account",
    account: { isActive: false },
    showGainLoss: false,
  },
  {
    name: "incomplete holding metadata",
    account: { currency: null, unit: null },
    showGainLoss: true,
  },
])(
  "decides G/L visibility before rendering for $name",
  async ({ account, showGainLoss }) => {
    db.account.findUnique.mockResolvedValue({ ...ledgerAccount, ...account });
    const page = await getLedgerPageData({ data });
    expect(page.showGainLoss).toBe(showGainLoss);
    expect(page.referenceCurrency).toBe("CHF");
    expect(page.navigationGroups).toHaveLength(
      page.account.type === AccountType.BALANCE ? 2 : 0,
    );
    expect(db.booking.findMany).toHaveBeenCalledTimes(
      page.account.type === AccountType.BALANCE && !showGainLoss ? 2 : 1,
    );
    expect(mocks.convert).not.toHaveBeenCalled();
  },
);
