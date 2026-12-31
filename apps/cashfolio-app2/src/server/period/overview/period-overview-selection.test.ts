import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanupOverview,
  convertBookingValueToReference,
  DEFAULT_PERIOD_VALUE,
  ensureAuthorizedForAccountBookId,
  getPeriodOverview,
  getUnitToReferenceExchangeRate,
  isEquityBookingQuery,
  prisma,
  resetOverview,
} from "./period-overview.test-support";
import { buildPeriodDisplay } from "../../../shared/reporting/period-display";

describe("getPeriodOverview", () => {
  beforeEach(resetOverview);
  afterEach(cleanupOverview);

  it.each(["all-time", "all-complete-years"])(
    "shows empty %s without valuing yesterday's opening posting",
    async (period) => {
      vi.setSystemTime(new Date("2026-01-01"));
      prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
        classificationSchemes: [],
        referenceCurrency: "CHF",
        startDate: new Date("2026-01-01"),
        periodCacheRevision: "opening",
      });
      prisma.account.findMany.mockResolvedValue([
        {
          id: "usd",
          name: "USD",
          type: "BALANCE",
          groupId: null,
          unit: "CURRENCY",
          currency: "USD",
        },
      ]);
      prisma.booking.groupBy.mockResolvedValue([
        {
          accountId: "usd",
          _sum: { value: 123 },
          _count: { _all: 1 },
        },
      ]);
      convertBookingValueToReference.mockRejectedValue(
        new Error("Quote failed"),
      );
      getUnitToReferenceExchangeRate.mockRejectedValue(
        new Error("Quote failed"),
      );
      const report = await getPeriodOverview({
        data: { accountBookId: "book-1", period },
      });
      expect(report).toMatchObject({
        selectedPeriodLabel: null,
        selectedPeriodValue: period,
        bookRevision: "opening",
        minBookingDate: "2026-01-01T00:00:00.000Z",
        referenceCurrency: "CHF",
        multiYear: { yearCount: 0 },
        stats: { endOfPeriodNetWorth: 0 },
      });
      expect(convertBookingValueToReference).not.toHaveBeenCalled();
      expect(getUnitToReferenceExchangeRate).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["last-year", "2025-01-01", "2026-04-16", "2025-12-31", 12],
    ["2025", "2025-01-02", "2026-04-16", "2025-12-31", 1],
    ["ytd", "2024-01-01", "2024-03-01", "2024-02-29", 2],
    ["ytd", "2024-01-01", "2024-03-02", "2024-03-01", 1],
    ["ytd", "2024-01-01", "2024-02-01", "2024-01-31", 1],
    ["12m-2025-12", "2025-10-01", "2026-01-01", "2025-12-31", 3],
    ["12m-2025-12", "2025-10-02", "2026-01-01", "2025-12-31", 1],
    ["12m-2025-12", "2025-12-01", "2026-01-01", "2025-12-31", 1],
    ["2025-12", "2025-01-01", "2026-01-01", "2025-12-31", 1],
  ] as const)(
    "uses the complete effective months for %s opened %s as of %s",
    async (period, opening, today, cutoff, divisor) => {
      vi.setSystemTime(new Date(today));
      prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
        classificationSchemes: [],
        referenceCurrency: "CHF",
        startDate: new Date(opening),
      });
      const report = await getPeriodOverview({
        data: { accountBookId: "book-1", period },
      });
      expect(report.periodDateRange.to.slice(0, 10)).toBe(cutoff);
      expect(report.multiYear).toBeUndefined();
      expect(buildPeriodDisplay(report)).toMatchObject({
        unit: "total",
        divisor: 1,
      });
      expect(buildPeriodDisplay(report, "annualAverage").unit).toBe("total");
      const display = buildPeriodDisplay(report, "monthlyAverage");
      expect(display.divisor).toBe(divisor);
      expect(display.unit).toBe(divisor === 1 ? "total" : "monthlyAverage");
      expect(display.flow("expenses").value).toBe(0);
      expect(display.savingsRate).toBeNull();
    },
  );

  it.each(["2025", "12m-2025-12"])(
    "tracks skipped conversions and counts inactive months for %s",
    async (period) => {
      vi.setSystemTime(new Date("2026-01-01"));
      prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
        classificationSchemes: [],
        referenceCurrency: "CHF",
        startDate: new Date("2025-10-01"),
      });
      prisma.booking.findMany.mockImplementation(async (args) =>
        !isEquityBookingQuery(args)
          ? []
          : ["CHF", "EUR"].map((currency) => ({
              id: currency,
              transactionId: currency,
              date: new Date("2025-12-31"),
              value: 100,
              unit: "CURRENCY",
              currency,
              cryptocurrency: null,
              symbol: null,
              tradeCurrency: null,
              account: {
                id: currency,
                name: currency,
                groupId: null,
                equityAccountSubtype: "EXPENSE",
              },
            })),
      );
      convertBookingValueToReference.mockImplementation(
        async ({ currency, value }) => (currency === "EUR" ? null : value),
      );
      const report = await getPeriodOverview({
        data: { accountBookId: "book-1", period },
      });
      const display = buildPeriodDisplay(report, "monthlyAverage");
      expect(display.flow("expenses")).toMatchObject({
        value: 33.33,
        total: 100,
        issue: "partial",
        divisor: 3,
      });
      expect(display.flow("expenses", "account:EUR")).toMatchObject({
        value: null,
        issue: "unavailable",
      });
      expect(display.flow("expenses", "account:CHF").value).toBe(33.33);
      expect(report.stats.expenses).toBe(100);
      expect(prisma.booking.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({ _count: { _all: true } }),
      );
    },
  );

  it.each(["last-5-years", "5y-2025"])(
    "uses complete years including a silent 2024 for %s",
    async (period) => {
      vi.setSystemTime(new Date("2026-07-15"));
      prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
        classificationSchemes: [],
        referenceCurrency: "CHF",
        startDate: new Date("2023-07-15"),
      });
      prisma.booking.findMany.mockImplementation(async (args) => {
        if (!isEquityBookingQuery(args)) return [];
        const { gte, lt } = args.where.date;
        return ["2023-12-31", "2025-12-31", "2026-01-01"]
          .map((id) => ({
            id,
            transactionId: id,
            date: new Date(id),
            value: 1200,
            unit: "CURRENCY",
            currency: "CHF",
            cryptocurrency: null,
            symbol: null,
            tradeCurrency: null,
            account: {
              id: "expense",
              name: "Repair",
              groupId: null,
              equityAccountSubtype: "EXPENSE",
            },
          }))
          .filter(({ date }) => date >= gte && date < lt);
      });
      const result = await getPeriodOverview({
        data: { accountBookId: "book-1", period },
      });
      expect(result).toMatchObject({
        selectedPeriodValue: period,
        selectedGranularity: "multi-year",
        selectedPeriodLabel: "2024–2025",
        selectedMonth: null,
        multiYear: { requestedYears: 5, yearCount: 2, monthCount: 24 },
        periodDateRange: {
          from: "2024-01-01T00:00:00.000Z",
          to: "2025-12-31T00:00:00.000Z",
        },
        bookingsCount: 1,
        stats: { expenses: 1200 },
      });
      expect(prisma.booking.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            date: { lt: new Date("2024-01-01") },
          }),
        }),
      );
    },
  );

  it("does not report the partial opening year as a complete year", async () => {
    vi.setSystemTime(new Date("2027-01-01"));
    const result = await getPeriodOverview({
      data: { accountBookId: "book-1", period: "last-3-years" },
    });
    expect(result).toMatchObject({
      selectedPeriodLabel: null,
      multiYear: { requestedYears: 3, yearCount: 0, monthCount: 0 },
      bookingsCount: 0,
    });
    expect(prisma.transaction.findMany).not.toHaveBeenCalled();
  });

  it("omits the date label until the first rolling month closes", async () => {
    vi.setSystemTime(new Date("2026-01-31T23:59:59Z"));
    const data = {
      accountBookId: "book-1",
      period: "12m-2026-01",
      locale: "en-US",
    } as const;
    expect((await getPeriodOverview({ data })).selectedPeriodLabel).toBeNull();

    vi.setSystemTime(new Date("2026-02-01T00:00:00Z"));
    expect((await getPeriodOverview({ data })).selectedPeriodLabel).toMatch(
      /Jan 8.*31, 2026/,
    );
  });

  it("uses accountBook.startDate as the first selectable period floor", async () => {
    vi.setSystemTime(new Date("2026-01-08T12:00:00.000Z"));
    prisma.booking.groupBy.mockResolvedValueOnce([
      { accountId: "asset-chf", _sum: { value: 100 } },
    ]);

    const result = await getPeriodOverview({
      data: { accountBookId: "book-1", period: "mtd" },
    });

    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledWith("book-1");
    expect(result.minBookingDate).toBe("2026-01-08T00:00:00.000Z");
    expect(result.stats.totalReturn).toBe(0);
    expect(result.stats.savings).toBe(0);
    expect(result.stats.income).toBe(0);
    expect(result.stats.expenses).toBe(0);
    expect(result.stats.gainsLosses).toBe(0);
    expect(result.stats.explicitGainLoss).toBe(0);
    expect(result.stats.realizedGainLoss).toBe(0);
    expect(result.stats.unrealizedGainLoss).toBe(0);
    expect(result.stats.endOfPeriodAssets).toBe(100);
    expect(result.stats.endOfPeriodLiabilities).toBe(0);
    expect(result.stats.endOfPeriodNetWorth).toBe(100);
    expect(result.expenseBreakdown.items).toEqual([]);
    expect(result.incomeBreakdown.items).toEqual([]);
    expect(prisma.transaction.findMany).not.toHaveBeenCalled();
  });

  it("returns a zeroed overview when no bookings are present", async () => {
    vi.setSystemTime(new Date("2026-05-10T10:00:00.000Z"));
    prisma.account.findMany.mockResolvedValue([]);

    const result = await getPeriodOverview({
      data: {
        accountBookId: "book-empty",
        period: "2026-01",
      },
    });

    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledWith("book-empty");
    expect(result.selectedPeriodValue).toBe("2026-01");
    expect(result.stats).toMatchObject({
      totalReturn: 0,
      savings: 0,
      income: 0,
      expenses: 0,
      gainsLosses: 0,
      endOfPeriodNetWorth: 0,
      endOfPeriodAssets: 0,
      endOfPeriodLiabilities: 0,
    });
    expect(result.bookingsCount).toBe(0);
    expect(result.convertedBookingsCount).toBe(0);
    expect(result.skippedBookingsCount).toBe(0);
    expect(result.expenseBreakdown.items).toEqual([]);
    expect(result.incomeBreakdown.items).toEqual([]);
    expect(
      result.accountBreakdownsByGrouping.accountStructure.assetBreakdown.items,
    ).toEqual([]);
    expect(
      result.accountBreakdownsByGrouping.accountStructure.liabilityBreakdown
        .items,
    ).toEqual([]);
  });

  it("ignores unsupported period values in input and falls back to default", async () => {
    vi.setSystemTime(new Date("2026-05-10T10:00:00.000Z"));

    const result = await getPeriodOverview({
      data: {
        accountBookId: "book-default-period",
        period: "not-a-real-period",
      },
    });

    expect(result.selectedPeriodValue).toBe(DEFAULT_PERIOD_VALUE);
  });
});
