import { beforeEach, describe, expect, it, vi } from "vitest";
import { moneyMultiply, type Money } from "../../../shared/money";
import { averageWindow } from "./monthly-averages";
import { loadBreakdownAverages } from "./monthly-averages.server";

const db = vi.hoisted(() => ({
  $executeRaw: vi.fn(),
  accountBook: { findUniqueOrThrow: vi.fn() },
  account: { findMany: vi.fn() },
  accountGroup: { findMany: vi.fn() },
  booking: { findMany: vi.fn() },
}));
vi.mock("../../../prisma.server", () => ({
  prisma: { $transaction: (read: (tx: typeof db) => unknown) => read(db) },
}));
vi.mock("../../valuation/reference-conversion.server", () => ({
  convertBookingValueToReference: async ({
    value,
    currency,
    date,
  }: {
    value: Money;
    currency: string;
    date: Date;
  }) => {
    if (currency === "GBP") return null;
    if (currency === "EUR")
      return moneyMultiply(
        value,
        date.toISOString().startsWith("2024-02") ? 2 : 3,
      );
    return value;
  },
}));

describe("complete UTC months", () => {
  it.each([
    ["2020-01-01", "2024-04-21", "2023-04-01", "2024-04-01", 12],
    ["2020-01-01", "2024-04-30", "2023-05-01", "2024-05-01", 12],
    ["2024-01-12", "2024-04-21", "2024-02-01", "2024-04-01", 2],
    ["2024-02-01", "2024-02-29", "2024-02-01", "2024-03-01", 1],
  ] as const)("from %s through %s", (start, end, from, exclusive, count) => {
    expect(averageWindow(new Date(start), new Date(end))).toEqual({
      queryStart: new Date(from),
      queryEndExclusive: new Date(exclusive),
      count,
    });
  });
});

const request = { accountBookId: "book", period: "2024-03" };
const book = {
  startDate: new Date("2024-01-12"),
  referenceCurrency: "USD",
  periodCacheRevision: "r1",
};
function booking(
  accountId: string,
  value: string,
  currency = "USD",
  date = "2024-02-05",
) {
  return {
    id: accountId + date,
    accountId,
    value,
    currency,
    date: new Date(date),
    unit: "CURRENCY",
  };
}

describe("breakdown averages snapshot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.accountBook.findUniqueOrThrow.mockResolvedValue(book);
    db.accountGroup.findMany.mockResolvedValue([
      { id: "food", name: "Food", parentGroupId: "home" },
      { id: "home", name: "Home", parentGroupId: null },
    ]);
    db.account.findMany.mockResolvedValue([
      {
        id: "groceries",
        name: "Groceries",
        groupId: "food",
        equityAccountSubtype: "EXPENSE",
      },
      {
        id: "dining",
        name: "Dining",
        groupId: "food",
        equityAccountSubtype: "EXPENSE",
      },
      {
        id: "salary",
        name: "Salary",
        groupId: null,
        equityAccountSubtype: "INCOME",
      },
    ]);
  });

  it("loads both sides once, excludes balance accounts and counts inactive months", async () => {
    db.booking.findMany.mockResolvedValue([
      booking("groceries", "450"),
      booking("salary", "-10", "EUR"),
      booking("salary", "-10", "EUR", "2024-03-15"),
      booking("dining", "5", "GBP"),
    ]);
    const result = await loadBreakdownAverages(request);
    expect(db.account.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          accountBookId: "book",
          type: "EQUITY",
          equityAccountSubtype: { in: ["INCOME", "EXPENSE"] },
        },
      }),
    );
    expect(db.booking.findMany).toHaveBeenCalledTimes(1);
    expect(db.booking.findMany.mock.calls[0][0].select).not.toHaveProperty(
      "transaction",
    );
    expect(db.booking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          accountBookId: "book",
          accountId: { in: ["groceries", "dining", "salary"] },
          date: { gte: new Date("2024-02-01"), lt: new Date("2024-04-01") },
        },
      }),
    );
    expect(result).toMatchObject({
      bookRevision: "r1",
      referenceCurrency: "USD",
      averages: {
        count: 2,
        from: "2024-02-01T00:00:00.000Z",
        to: "2024-03-31T00:00:00.000Z",
        income: {
          skipped: 0,
          total: 25,
          rows: [{ id: "account:salary", average: 25 }],
        },
        expense: {
          skipped: 1,
          total: 225,
          rows: [
            { id: "group:food", parentId: "group:home", average: 225 },
            { id: "account:groceries", parentId: "group:food", average: 225 },
            { id: "group:home", average: 225 },
            { id: "account:dining", parentId: "group:food", average: null },
          ],
        },
      },
    });
  });

  it("rounds monthly group and book totals before averaging, independently of children", async () => {
    db.booking.findMany.mockResolvedValue([
      booking("groceries", "10.004"),
      booking("dining", "10.004"),
      booking("groceries", "0.004", "USD", "2024-03-01"),
    ]);
    const { averages } = await loadBreakdownAverages(request);
    expect(averages?.expense.total).toBe(10.005);
    expect(
      averages?.expense.rows.find((row) => row.id === "group:home")?.average,
    ).toBe(10.005);
    expect(
      averages?.expense.rows.find((row) => row.id === "account:groceries")
        ?.average,
    ).toBe(5);
  });

  it("distinguishes no complete month from no category activity without an unfiltered read", async () => {
    const early = await loadBreakdownAverages({
      ...request,
      period: "2024-01",
    });
    expect(early.averages).toBeNull();
    expect(db.account.findMany).not.toHaveBeenCalled();
    db.account.findMany.mockResolvedValue([]);
    const quiet = await loadBreakdownAverages(request);
    expect(quiet.averages?.income).toEqual({ total: 0, rows: [], skipped: 0 });
    expect(db.booking.findMany).not.toHaveBeenCalled();
  });

  it("keeps historical rows and shows unavailable averages when no booking can be valued", async () => {
    db.booking.findMany.mockResolvedValue([booking("groceries", "45", "GBP")]);
    const { averages } = await loadBreakdownAverages(request);
    expect(averages?.expense).toMatchObject({
      total: null,
      skipped: 1,
      rows: [
        { id: "group:food", average: null },
        { id: "account:groceries", average: null },
        { id: "group:home", average: null },
      ],
    });
    expect(averages?.income).toEqual({ total: 0, skipped: 0, rows: [] });
  });
});
