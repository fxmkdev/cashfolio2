import { beforeEach, describe, expect, test, vi } from "vitest";
import { EquityAccountSubtype, Unit } from "../../../.prisma-client/enums";
import type { Money, MoneyInput } from "../../../shared/money";
import { toMoney } from "../../../shared/money";
import {
  computePeriodHoldingGainLoss,
  convertBookingValueToReferenceDetails,
  createBaseData,
  getOrLoadPeriodBaseData,
  loadPeriodHistoryPointMetricsWithCacheability,
  processPeriodEquityBookingsFromBaseData,
  resetHistoryMetrics,
} from "./period-history-point-metrics.server.test-support";

describe("loadPeriodHistoryPointMetrics", () => {
  beforeEach(resetHistoryMetrics);

  test("keeps priced expenses and flags a missing conversion, but accepts inactive periods", async () => {
    const equity = await vi.importActual<
      typeof import("../overview/period-equity-bookings")
    >("../overview/period-equity-bookings");
    processPeriodEquityBookingsFromBaseData.mockImplementation(
      equity.processPeriodEquityBookingsFromBaseData,
    );
    computePeriodHoldingGainLoss.mockResolvedValue({
      realizedGainLoss: toMoney(0),
      unrealizedGainLoss: toMoney(0),
      skippedCount: 0,
    });
    convertBookingValueToReferenceDetails
      .mockResolvedValueOnce({ value: toMoney(50), source: "identity" })
      .mockResolvedValueOnce({ value: null, source: "missing" });
    const baseData = createBaseData({
      overrides: {
        referenceCurrency: "EUR",
        equityBookings: ["EUR", "USD"].map((currency) => ({
          id: currency,
          accountId: "expenses",
          accountName: "Expenses",
          accountGroupId: null,
          equityAccountSubtype: EquityAccountSubtype.EXPENSE,
          transactionId: currency,
          date: new Date("2026-02-10"),
          value: toMoney(50),
          unit: Unit.CURRENCY,
          currency,
          cryptocurrency: null,
          symbol: null,
          tradeCurrency: null,
        })),
      },
    });
    const load = loadPeriodHistoryPointMetricsWithCacheability;
    const partial = await load({ accountBookId: "book-1", baseData });
    expect(partial.metrics.expenses.toNumber()).toBe(50);
    expect(partial.metrics.incomplete).toEqual({
      flows: true,
      balances: false,
    });
    expect(partial.cacheableFromPermanentValuationCache).toBe(false);

    const inactive = await load({
      accountBookId: "book-1",
      baseData: createBaseData(),
    });
    expect(inactive.metrics.expenses.isZero()).toBe(true);
    expect(inactive.metrics.incomplete).toBeUndefined();
    expect(inactive.cacheableFromPermanentValuationCache).toBe(true);
  });

  test("rejects a skipped holding valuation even without a rate lookup", async () => {
    processPeriodEquityBookingsFromBaseData.mockResolvedValue({
      skippedCount: 0,
    });
    computePeriodHoldingGainLoss.mockResolvedValue({
      realizedGainLoss: toMoney(0),
      unrealizedGainLoss: toMoney(0),
      skippedCount: 1,
    });
    const result = await loadPeriodHistoryPointMetricsWithCacheability({
      accountBookId: "book-1",
      baseData: createBaseData(),
    });
    expect(result.metrics.incomplete).toEqual({ flows: true, balances: false });
    expect(result.cacheableFromPermanentValuationCache).toBe(false);
  });

  test("marks metrics cacheable only when valuation sources are permanent", async () => {
    const baseData = createBaseData({
      overrides: {
        equityBookings: [
          {
            id: "booking-1",
            accountId: "income-1",
            accountName: "Income",
            accountGroupId: null,
            equityAccountSubtype: EquityAccountSubtype.INCOME,
            transactionId: "transaction-1",
            date: new Date("2026-02-10T00:00:00.000Z"),
            value: toMoney(100),
            unit: Unit.CURRENCY,
            currency: "USD",
            cryptocurrency: null,
            symbol: null,
            tradeCurrency: null,
          },
        ],
      },
    });
    getOrLoadPeriodBaseData.mockResolvedValue(baseData);
    processPeriodEquityBookingsFromBaseData.mockImplementation(
      async ({
        convertBookingToReference,
      }: {
        convertBookingToReference: (booking: {
          value: MoneyInput;
          unit: Unit;
          currency: string | null;
          cryptocurrency: string | null;
          symbol: string | null;
          tradeCurrency: string | null;
          date: Date;
        }) => Promise<Money | null>;
      }) => {
        await convertBookingToReference({
          value: toMoney(100),
          unit: Unit.CURRENCY,
          currency: "USD",
          cryptocurrency: null,
          symbol: null,
          tradeCurrency: null,
          date: new Date("2026-02-10T00:00:00.000Z"),
        });
        return { skippedCount: 0 };
      },
    );
    computePeriodHoldingGainLoss.mockResolvedValue({
      realizedGainLoss: toMoney(0),
      unrealizedGainLoss: toMoney(0),
      convertedCount: 0,
      skippedCount: 0,
    });
    convertBookingValueToReferenceDetails.mockResolvedValue({
      value: toMoney(100),
      source: "provider",
    });

    const result = await loadPeriodHistoryPointMetricsWithCacheability({
      accountBookId: "book-1",
      period: "2026-02",
    });

    expect(result.cacheableFromPermanentValuationCache).toBe(false);
  });
});
