import { beforeEach, describe, expect, it, vi } from "vitest";
import { moneyMultiply, type Money } from "../../../shared/money";
import { withResourceRequest } from "../../resource-context.server";
import { averageWindows } from "./breakdown-averages";
import { loadBreakdownAverages } from "./breakdown-averages.server";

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
    expect(averageWindows(new Date(start), new Date(end), "month")).toEqual({
      ranges: [
        { queryStart: new Date(from), queryEndExclusive: new Date(exclusive) },
      ],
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

  it.each([undefined, "previous", "average"] as const)(
    "skips multi-year category reads for mode %s",
    async (mode) => {
      for (const period of ["last-5-years", "5y-2025"]) {
        const result = await loadBreakdownAverages({
          ...request,
          mode,
          period,
        });
        expect(result.averages).toBeNull();
        expect(result.periods).toEqual(mode ? [] : undefined);
      }
      expect(db.accountGroup.findMany).not.toHaveBeenCalled();
      expect(db.account.findMany).not.toHaveBeenCalled();
      expect(db.booking.findMany).not.toHaveBeenCalled();
    },
  );

  it("uses only the selected dates for a partial manual category comparison", async () => {
    db.booking.findMany.mockResolvedValue([
      booking("groceries", "20", "USD", "2024-12-17"),
    ]);
    const result = await loadBreakdownAverages({
      ...request,
      period: "months_2025-01-01_2025-03-17",
      mode: "months_2024-10-01_2024-12-31",
    });
    expect(result.periods).toEqual([
      {
        periodValue: "months_2024-10-01_2024-12-17",
        from: "2024-10-01",
        to: "2024-12-17",
      },
    ]);
    expect(result.averages).toMatchObject({
      count: 1,
      expense: { total: 20 },
      income: { total: 0 },
    });
    expect(db.booking.findMany).toHaveBeenCalledTimes(1);
    expect(db.booking.findMany.mock.calls[0][0].where.date).toEqual({
      gte: new Date("2024-10-01"),
      lt: new Date("2024-12-18"),
    });
  });
  it("uses only the previous window and preserves unavailable activity", async () => {
    db.booking.findMany.mockResolvedValue([
      booking("salary", "-200"),
      booking("groceries", "12", "GBP"),
    ]);
    const previous = await loadBreakdownAverages({
      ...request,
      mode: "previous",
    });
    expect(previous.periods).toEqual([
      { periodValue: "2024-02", from: "2024-02-01", to: "2024-02-29" },
    ]);
    expect(previous.averages).toMatchObject({
      count: 1,
      income: { total: 200 },
      expense: { total: null, skipped: 1 },
    });
    const insufficient = await loadBreakdownAverages({
      ...request,
      mode: "average",
    });
    expect(insufficient.averages).toBeNull();
    expect(db.booking.findMany).toHaveBeenCalledTimes(1);
  });

  it("matches elapsed dates, ignores gaps and includes quiet windows in both sides", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2024-05-16T15:00:00Z"));
      db.booking.findMany.mockResolvedValue([
        booking("groceries", "30"),
        booking("salary", "-300", "USD", "2024-03-15"),
        booking("dining", "120", "GBP", "2024-02-16"),
        booking("groceries", "3", "USD", "2024-03-29"),
      ]);
      const result = await loadBreakdownAverages({
        ...request,
        period: "mtd",
        mode: "average",
      });
      expect(result.periods?.map((p) => p.to)).toEqual([
        "2024-02-15",
        "2024-03-15",
        "2024-04-15",
      ]);
      expect(result.averages).toMatchObject({
        count: 3,
        income: { total: 100 },
        expense: { total: 10, skipped: 0 },
      });
      expect(result.averages?.expense.rows.map((row) => row.id)).not.toContain(
        "account:dining",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("rounds each year's totals independently before taking the historical average", async () => {
    db.accountBook.findUniqueOrThrow.mockResolvedValue({
      ...book,
      startDate: new Date("2021-01-01"),
    });
    db.booking.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        booking("groceries", "1.004", "USD", "2022-02-03"),
        booking("dining", "2.004", "USD", "2022-06-11"),
      ])
      .mockResolvedValueOnce([
        booking("groceries", "3.004", "USD", "2023-04-01"),
      ]);
    const result = await loadBreakdownAverages({
      ...request,
      period: "2024",
      mode: "average",
    });
    expect(result.averages?.expense.total).toBeCloseTo(6.01 / 3);
    expect(
      result.averages?.expense.rows.find((row) => row.id === "group:food")
        ?.average,
    ).toBeCloseTo(6.01 / 3);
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
        ranges: [
          { from: "2024-02-01T00:00:00.000Z", to: "2024-03-31T00:00:00.000Z" },
        ],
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

  it("averages only the three preceding years, including a year with no bookings", async () => {
    db.accountBook.findUniqueOrThrow.mockResolvedValue({
      ...book,
      startDate: new Date("2020-01-01"),
    });
    db.booking.findMany
      .mockResolvedValueOnce([booking("groceries", "900", "USD", "2021-01-01")])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        booking("salary", "-3000", "USD", "2023-01-10"),
        booking("groceries", "600", "USD", "2023-12-31"),
      ]);
    const { averages } = await loadBreakdownAverages({
      ...request,
      period: "2024",
    });
    expect(
      db.booking.findMany.mock.calls.map(([query]) => query.where.date),
    ).toEqual([
      { gte: new Date("2021-01-01"), lt: new Date("2022-01-01") },
      { gte: new Date("2022-01-01"), lt: new Date("2023-01-01") },
      { gte: new Date("2023-01-01"), lt: new Date("2024-01-01") },
    ]);
    expect(averages).toMatchObject({
      count: 3,
      income: { total: 1000, rows: [{ id: "account:salary", average: 1000 }] },
      expense: {
        total: 500,
        rows: [
          { id: "group:food", average: 500 },
          { id: "account:groceries", average: 500 },
          { id: "group:home", average: 500 },
        ],
      },
    });
  });

  it("uses the same YTD cutoff, clamping leap day and excluding the partial opening year", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2024-03-01T12:00:00Z"));
      db.accountBook.findUniqueOrThrow.mockResolvedValue({
        ...book,
        startDate: new Date("2021-01-02"),
      });
      db.booking.findMany
        .mockResolvedValueOnce([
          booking("groceries", "10.004", "USD", "2022-01-05"),
          booking("groceries", "10.004", "USD", "2022-02-05"),
        ])
        .mockResolvedValueOnce([]);
      const { averages } = await loadBreakdownAverages({
        ...request,
        period: "ytd",
      });
      expect(
        db.booking.findMany.mock.calls.map(([query]) => query.where.date),
      ).toEqual([
        { gte: new Date("2022-01-01"), lt: new Date("2022-03-01") },
        { gte: new Date("2023-01-01"), lt: new Date("2023-03-01") },
      ]);
      expect(averages).toMatchObject({ count: 2, expense: { total: 10.005 } });
    } finally {
      vi.useRealTimers();
    }
  });

  it("compares consecutive rolling years through month end", async () => {
    db.accountBook.findUniqueOrThrow.mockResolvedValue({
      ...book,
      startDate: new Date("2022-03-02"),
    });
    db.booking.findMany
      .mockResolvedValueOnce([booking("groceries", "1400")])
      .mockResolvedValueOnce([]);
    const { averages } = await loadBreakdownAverages({
      ...request,
      period: "12m-2026-02",
    });
    expect(averages).toMatchObject({
      count: 2,
      ranges: [
        { from: "2023-03-01T00:00:00.000Z", to: "2024-02-29T00:00:00.000Z" },
        { from: "2024-03-01T00:00:00.000Z", to: "2025-02-28T00:00:00.000Z" },
      ],
      expense: { total: 700 },
    });
  });

  it("stops reading prior years when the report request is cancelled", async () => {
    const controller = new AbortController();
    db.accountBook.findUniqueOrThrow.mockResolvedValue({
      ...book,
      startDate: new Date("2020-01-01"),
    });
    db.booking.findMany.mockImplementationOnce(async () => {
      controller.abort();
      return [];
    });
    const response = await withResourceRequest(controller.signal, async () => {
      await loadBreakdownAverages({ ...request, period: "2024" });
      return new Response();
    });
    expect(response.status).toBe(503);
    expect(db.booking.findMany).toHaveBeenCalledTimes(1);
  });

  it("skips the booking query when fewer than two prior years are covered", async () => {
    db.accountBook.findUniqueOrThrow.mockResolvedValue({
      ...book,
      startDate: new Date("2022-01-02"),
    });
    const result = await loadBreakdownAverages({ ...request, period: "2024" });
    expect(result.averages).toBeNull();
    expect(db.booking.findMany).not.toHaveBeenCalled();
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
