import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  resolvePeriodSelection,
  getPeriodEndExclusive,
} from "../period-selection";
import { addUtcDays } from "../../../shared/date";
import { Unit } from "../../../.prisma-client/enums";
import { toMoney } from "../../../shared/money";
import {
  baseData,
  cleanupReconciliationFixture,
  getPeriodGainLossReconciliation,
  getPeriodGainLossReconciliationPageData,
  loadAccountGainLossSources,
  resetReconciliationFixture,
  setAccounts,
} from "./period-gain-loss-reconciliation.test-support";

beforeEach(resetReconciliationFixture);
afterEach(cleanupReconciliationFixture);

describe("getPeriodGainLossReconciliation", () => {
  it("reconciles a shortened multi-year pin in actual amounts", async () => {
    const minPeriodDate = new Date("2023-07-15");
    const period = "5y-2025";
    const selection = resolvePeriodSelection({
      periodValue: period,
      firstBookingDate: minPeriodDate,
    });
    baseData.selection = {
      ...selection,
      minPeriodDate,
      initialHoldingDate: addUtcDays(selection.from, -1),
      queryEndExclusive: getPeriodEndExclusive(selection.to),
      isBeforeAccountBookStart: false,
    };
    const accountId = "cash";
    setAccounts([{ id: accountId, unit: Unit.CURRENCY, currency: "CHF" }]);
    loadAccountGainLossSources.mockResolvedValue({
      node: {
        label: "Cash",
        realizedGainLoss: toMoney(1200),
        unrealizedGainLoss: toMoney(0),
        totalGainLoss: toMoney(1200),
        account: {
          kind: "account",
          recordedGainLoss: toMoney(1200),
          calculatedRealizedGainLoss: toMoney(0),
        },
      },
      recordedAdjustments: [
        {
          id: "adjustment",
          date: "2025-12-31T00:00:00.000Z",
          transactionId: "tx",
          description: null,
          amount: toMoney(1200),
        },
      ],
      executionResiduals: [],
    });
    const page = await getPeriodGainLossReconciliationPageData({
      data: { accountBookId: "book-1", accountId, period },
    });
    expect(page).toMatchObject({
      reportPeriodValue: period,
      reportPeriodLabel: "2024–2025",
      reconciliation: {
        multiYear: { requestedYears: 5, yearCount: 2, monthCount: 24 },
        periodDateRange: {
          from: "2024-01-01T00:00:00.000Z",
          to: "2025-12-31T00:00:00.000Z",
        },
        summary: { totalGainLoss: 1200 },
        sources: {
          recordedGainLoss: 1200,
          recordedAdjustments: [{ transactionId: "tx", amount: 1200 }],
        },
      },
    });
  });

  it("returns no breadcrumb date for a rolling period before the book opened", async () => {
    baseData.selection = {
      ...baseData.selection,
      granularity: "rolling",
      periodSpecifier: "rolling",
      periodValue: "12m-2026-02",
      minPeriodDate: new Date("2026-03-05"),
      isBeforeAccountBookStart: true,
    };
    const response = await getPeriodGainLossReconciliationPageData({
      data: {
        accountBookId: "book-1",
        accountId: "asset-1",
        period: "12m-2026-02",
        locale: "en-US",
      },
    });
    expect(response).toEqual({
      reportPeriodValue: "12m-2026-02",
      reportPeriodLabel: null,
      reconciliation: null,
    });
  });

  it.each(["reference-currency", "unattributed"])(
    "serializes recorded %s explanations without requiring a calculated holding",
    async (kind) => {
      const accountId =
        kind === "reference-currency"
          ? "chf-portfolio"
          : "explicit-unattributed:multiple-counterparts";
      const identity = {
        id: accountId,
        name: "Recorded Portfolio",
        unit: Unit.CURRENCY,
        currency: "CHF",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
      };
      const contribution = {
        ...identity,
        accountId,
        accountName: identity.name,
        currency: kind === "reference-currency" ? "USD" : "CHF",
        sourceKind: "EXPLICIT",
        realizedGainLoss: toMoney("12.34"),
        unrealizedGainLoss: toMoney(0),
      };
      setAccounts(kind === "reference-currency" ? [identity] : []);
      loadAccountGainLossSources.mockResolvedValue({
        contribution,
        node: {
          label: identity.name,
          realizedGainLoss: toMoney("12.34"),
          unrealizedGainLoss: toMoney(0),
          totalGainLoss: toMoney("12.34"),
          account: {
            kind: kind === "reference-currency" ? "account" : "unattributed",
            calculatedRealizedGainLoss: toMoney(0),
            recordedGainLoss: toMoney("12.34"),
            explanation: { kind: "unclassified" as const },
          },
        },
        recordedAdjustments: [
          {
            id: "booking",
            date: "2026-02-03T00:00:00.000Z",
            transactionId: "tx",
            description: "Manual adjustment",
            amount: toMoney("12.34"),
          },
        ],
        executionResiduals: [],
      });
      const response = await getPeriodGainLossReconciliation({
        data: { accountBookId: "book-1", accountId, period: "2026-02" },
      });
      expect(response?.summary).toEqual({
        realizedGainLoss: 12.34,
        unrealizedGainLoss: 0,
        totalGainLoss: 12.34,
      });
      expect(response?.target).toEqual({
        accountId,
        accountName: identity.name,
        isVirtual: kind === "unattributed",
        unit: Unit.CURRENCY,
        unitLabel: "CHF",
        currency: "CHF",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
      });
      expect(response?.sources).toMatchObject({
        calculatedRealizedGainLoss: 0,
        recordedGainLoss: 12.34,
        attributionExplanation: { kind: "unclassified" as const },
        recordedAdjustments: [{ transactionId: "tx", amount: 12.34 }],
      });
      expect(response?.realizedEvents).toEqual([]);
      expect(
        JSON.parse(JSON.stringify(response)).sources.recordedAdjustments[0]
          .amount,
      ).toBe(12.34);
    },
  );

  it("returns null for unsupported targets", async () => {
    setAccounts([]);

    const response = await getPeriodGainLossReconciliation({
      data: {
        accountBookId: "book-1",
        accountId: "unknown-account",
        period: "2026-02",
      },
    });

    expect(response).toBeNull();
  });

  it("returns the report period label for unsupported targets", async () => {
    setAccounts([]);

    const response = await getPeriodGainLossReconciliationPageData({
      data: {
        accountBookId: "book-1",
        accountId: "unknown-account",
        period: "2026-02",
        locale: "de-CH",
      },
    });

    expect(response).toEqual({
      reportPeriodValue: "2026-02",
      reportPeriodLabel: "Februar 2026",
      reconciliation: null,
    });
  });
});
