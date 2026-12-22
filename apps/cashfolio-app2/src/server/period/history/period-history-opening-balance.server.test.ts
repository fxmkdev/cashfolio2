import { toNumericMoney } from "../../money-boundary";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AccountType, Unit } from "../../../.prisma-client/enums";

const prisma = vi.hoisted(() => ({
  booking: {
    groupBy: vi.fn(),
  },
}));

const loadTransferClearingUnitBuckets = vi.hoisted(() => vi.fn());
const convertBookingValueToReferenceDetails = vi.hoisted(() => vi.fn());

vi.mock("../../../prisma.server", () => ({
  prisma,
}));

vi.mock("../transfer-clearing/period-transfer-clearing.server", async () => {
  const actual = await vi.importActual<
    typeof import("../transfer-clearing/period-transfer-clearing.server")
  >("../transfer-clearing/period-transfer-clearing.server");
  return {
    ...actual,
    loadTransferClearingUnitBuckets,
  };
});

vi.mock("../period-conversion.server", () => ({
  convertBookingValueToReferenceDetails,
}));

import { loadHistoryOpeningBalancePoint } from "./period-history-opening-balance.server";

describe("loadHistoryOpeningBalancePoint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("normalizes start-date boundaries and computes balances including transfer-clearing virtual accounts", async () => {
    const balanceAccounts = [
      {
        id: "asset-1",
        name: "Cash",
        groupId: null,
        type: AccountType.BALANCE,
        isCashAccount: false,
        unit: Unit.CURRENCY,
        currency: "CHF",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
      },
      {
        id: "liability-1",
        name: "Credit Card",
        groupId: null,
        type: AccountType.BALANCE,
        isCashAccount: false,
        unit: Unit.CURRENCY,
        currency: "CHF",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
      },
    ];

    prisma.booking.groupBy.mockResolvedValue([
      {
        accountId: "asset-1",
        _sum: { value: 100 },
      },
      {
        accountId: "liability-1",
        _sum: { value: -40 },
      },
    ]);

    loadTransferClearingUnitBuckets.mockResolvedValue([
      {
        unitKey: "currency:USD",
        unitLabel: "USD",
        unitType: "currency",
        unit: Unit.CURRENCY,
        currency: "USD",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
        isNonReferenceUnit: true,
        rawBalance: -20,
        bookings: [],
      },
    ]);

    convertBookingValueToReferenceDetails.mockImplementation(
      async ({ value }: { value: number }) => ({ value, source: "identity" }),
    );

    const result = await loadHistoryOpeningBalancePoint({
      balanceAccounts,
      allAccountGroups: [],
      accountBookId: "book-1",
      accountBookStartDate: new Date("2026-01-05T15:42:00.000Z"),
      referenceCurrency: "CHF",
    });

    expect(prisma.booking.groupBy).toHaveBeenCalledWith({
      by: ["accountId"],
      where: {
        accountBookId: "book-1",
        accountId: { in: ["asset-1", "liability-1"] },
        date: {
          lt: new Date("2026-01-05T00:00:00.000Z"),
        },
      },
      _sum: {
        value: true,
      },
    });

    expect(loadTransferClearingUnitBuckets).toHaveBeenCalledWith({
      accountBookId: "book-1",
      periodEndExclusive: new Date("2026-01-05T00:00:00.000Z"),
      referenceCurrency: "CHF",
    });

    expect(toNumericMoney(result)).toEqual({
      date: "2026-01-04T00:00:00.000Z",
      label: "Opening Balance",
      assets: 120,
      liabilities: 40,
      netWorth: 80,
    });
    expect(toNumericMoney("scopedMetricValue" in result)).toBe(false);
  });

  test.each(["timeSeries", "fallback", "missing", "provider"] as const)(
    "checks opening balance reuse with a %s valuation",
    async (source) => {
      const balanceAccounts = [
        {
          id: "foreign",
          name: "Cash",
          groupId: null,
          type: AccountType.BALANCE,
          isCashAccount: false,
          unit: Unit.CURRENCY,
          currency: "EUR",
          cryptocurrency: null,
          symbol: null,
          tradeCurrency: null,
        },
      ];

      prisma.booking.groupBy.mockResolvedValue([
        { accountId: "foreign", _sum: { value: 10 } },
      ]);
      loadTransferClearingUnitBuckets.mockResolvedValue([]);
      convertBookingValueToReferenceDetails.mockResolvedValue({
        source,
        value: source === "missing" ? null : 12,
      });
      const onUncacheable = vi.fn();
      const point = await loadHistoryOpeningBalancePoint({
        balanceAccounts,
        allAccountGroups: [],
        accountBookId: "book-1",
        accountBookStartDate: new Date("2026-01-05T00:00:00Z"),
        referenceCurrency: "CHF",
        onUncacheable,
      });
      expect(toNumericMoney(point.netWorth)).toBe(
        source === "missing" ? 0 : 12,
      );
      expect(onUncacheable.mock.calls.length > 0).toBe(source !== "timeSeries");
    },
  );

  test("resolves scoped Net Worth opening balance from account groups", async () => {
    const balanceAccounts = [
      {
        id: "asset-1",
        name: "Cash",
        groupId: "group-assets",
        type: AccountType.BALANCE,
        isCashAccount: false,
        unit: Unit.CURRENCY,
        currency: "CHF",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
      },
      {
        id: "asset-2",
        name: "Brokerage",
        groupId: "group-other",
        type: AccountType.BALANCE,
        isCashAccount: false,
        unit: Unit.CURRENCY,
        currency: "CHF",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
      },
    ];
    const allAccountGroups = [
      { id: "group-assets", name: "Assets", parentGroupId: null },
      { id: "group-other", name: "Other", parentGroupId: null },
    ];
    prisma.booking.groupBy.mockResolvedValue([
      { accountId: "asset-1", _sum: { value: 75 } },
      { accountId: "asset-2", _sum: { value: 25 } },
    ]);
    loadTransferClearingUnitBuckets.mockResolvedValue([]);
    convertBookingValueToReferenceDetails.mockImplementation(
      async ({ value }: { value: number }) => ({ value, source: "identity" }),
    );

    const result = await loadHistoryOpeningBalancePoint({
      balanceAccounts,
      allAccountGroups,
      accountBookId: "book-1",
      accountBookStartDate: new Date("2026-01-05T15:42:00.000Z"),
      referenceCurrency: "CHF",
      metricScopeFilter: {
        metric: "netWorth",
        scope: "group:group-assets",
      },
    });

    expect(toNumericMoney(result)).toEqual({
      date: "2026-01-04T00:00:00.000Z",
      label: "Opening Balance",
      assets: 100,
      liabilities: 0,
      netWorth: 100,
      scopedMetricValue: 75,
    });
  });
  test.each(["netWorth"] as const)(
    "sums signed %s opening balances in mixed-sign groups",
    async (metric) => {
      const balanceAccounts = [
        {
          id: "overdraft",
          name: "Bank",
          groupId: "mixed",
          type: AccountType.BALANCE,
          isCashAccount: false,
          unit: Unit.CURRENCY,
          currency: "CHF",
          cryptocurrency: null,
          symbol: null,
          tradeCurrency: null,
        },
        {
          id: "overpayment",
          name: "Card",
          groupId: "mixed",
          type: AccountType.BALANCE,
          isCashAccount: false,
          unit: Unit.CURRENCY,
          currency: "CHF",
          cryptocurrency: null,
          symbol: null,
          tradeCurrency: null,
        },
      ];
      const allAccountGroups = [
        { id: "mixed", name: "Mixed", parentGroupId: null },
      ];
      prisma.booking.groupBy.mockResolvedValue([
        { accountId: "overdraft", _sum: { value: -25 } },
        { accountId: "overpayment", _sum: { value: 10 } },
      ]);
      loadTransferClearingUnitBuckets.mockResolvedValue([]);
      convertBookingValueToReferenceDetails.mockImplementation(
        async ({ value }: { value: number }) => ({ value, source: "identity" }),
      );
      const result = await loadHistoryOpeningBalancePoint({
        balanceAccounts,
        allAccountGroups,
        accountBookId: "book-1",
        accountBookStartDate: new Date("2026-01-05T00:00:00Z"),
        referenceCurrency: "CHF",
        metricScopeFilter: { metric, scope: "group:mixed" },
      });
      expect(toNumericMoney(result)).toMatchObject({
        assets: 10,
        liabilities: 25,
        netWorth: -15,
        scopedMetricValue: -15,
      });
    },
  );
});
