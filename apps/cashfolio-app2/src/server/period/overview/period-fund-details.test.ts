import { beforeEach, afterEach, describe, it, expect } from "vitest";
import { EquityAccountSubtype, Unit } from "../../../.prisma-client/enums";
import {
  FUND_PAGE_SIZE,
  type FundDetailQuery,
} from "../../../shared/reporting/flow-of-funds";
import {
  cleanupOverview,
  resetOverview,
  ensureAuthorizedForAccountBookId,
  convertBookingValueToReference,
  prisma,
  isEquityBookingQuery,
  getPeriodOverview,
} from "./period-overview.test-support";
import { fundRevision } from "../flow-of-funds/contributions";
const { getFundTransactions } = await import("../../period");
const data: FundDetailQuery = {
  accountBookId: "book",
  period: "2026-02",
  accountId: "rent",
  revision: fundRevision("revision", {
    from: "2026-02-01T00:00:00.000Z",
    to: "2026-02-28T00:00:00.000Z",
  }),
  kind: "source",
  scope: "all",
  page: 0,
};

describe("Flow of Funds details", () => {
  beforeEach(() => {
    resetOverview();
    prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
      classificationSchemes: [],
      startDate: new Date("2026-01-01"),
      referenceCurrency: "CHF",
      periodCacheRevision: "revision",
    });
    prisma.booking.findMany.mockImplementation(async (query) =>
      isEquityBookingQuery(query)
        ? Array.from({ length: FUND_PAGE_SIZE + 1 }, (_, i) => ({
            id: "booking-" + i,
            transactionId: "transaction-" + String(i).padStart(2, "0"),
            date: new Date("2026-02-01"),
            value: 12,
            unit: Unit.CURRENCY,
            currency: "CHF",
            account: {
              id: "rent",
              groupId: null,
              name: "Rent",
              equityAccountSubtype: EquityAccountSubtype.EXPENSE,
            },
          }))
        : [],
    );
  });
  afterEach(cleanupOverview);
  it("authorizes, filters and pages stable transaction IDs", async () => {
    const page = await getFundTransactions({ data: { ...data, page: 1 } });
    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledWith("book");
    expect(page).toMatchObject({
      total: 51,
      rows: [{ id: "transaction-50", amount: -12 }],
    });
    expect(
      await getFundTransactions({ data: { ...data, accountId: "other" } }),
    ).toEqual({ total: 0, rows: [] });
  });
  it("filters source details before pagination and rejects directions on valuation requests", async () => {
    await expect(
      getFundTransactions({ data: { ...data, direction: "inflows" } }),
    ).resolves.toEqual({ rows: [], total: 0 });
    await expect(
      getFundTransactions({
        data: { ...data, direction: "outflows", page: 1 },
      }),
    ).resolves.toMatchObject({ total: 51, rows: [{ amount: -12 }] });
    await expect(
      getFundTransactions({
        data: { ...data, kind: "valuation", direction: "inflows" },
      }),
    ).rejects.toThrow("Invalid flow");
    await expect(
      getFundTransactions({
        data: { ...data, direction: "other" as FundDetailQuery["direction"] },
      }),
    ).rejects.toThrow("Invalid flow");
  });
  it("rejects stale Dashboard data or an invalid page", async () => {
    await expect(
      getFundTransactions({ data: { ...data, revision: "stale" } }),
    ).rejects.toThrow("dashboard has changed");
    await expect(
      getFundTransactions({ data: { ...data, page: -1 } }),
    ).rejects.toThrow("Invalid flow");
  });
  it("rejects different reporting dates even with the same book revision", async () => {
    await expect(
      getFundTransactions({ data: { ...data, period: "2026-01" } }),
    ).rejects.toThrow("dashboard has changed");
  });
  it("does not read before authorization", async () => {
    ensureAuthorizedForAccountBookId.mockRejectedValueOnce(new Error("denied"));
    await expect(getFundTransactions({ data })).rejects.toThrow("denied");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it("flags unavailable conversions and never turns them into valuation effects", async () => {
    convertBookingValueToReference.mockResolvedValue(null);
    const result = await getPeriodOverview({ data });
    expect(result.flowOfFunds.all).toMatchObject({
      partial: true,
      movement: 0,
      valuation: 0,
      inflows: 0,
      outflows: 0,
    });
  });
});
