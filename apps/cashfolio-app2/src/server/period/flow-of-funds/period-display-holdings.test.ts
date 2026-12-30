import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AccountTrackingMethod,
  EquityAccountSubtype,
} from "../../../.prisma-client/enums";
import { toMoney } from "../../../shared/money";
import type { FundNode } from "../../../shared/reporting/flow-of-funds";
import { buildPeriodDisplay } from "../../../shared/reporting/period-display";
import { book, date, fiveYears, leg, load } from "./report.test-support";

const transferDay = new Date("2026-02-12");
const usd = (id: string, value: number, day = date) =>
  leg(id, value, day, null, "USD");
afterEach(() => vi.restoreAllMocks());

async function tracked(
  transactions: Parameters<typeof book>[0],
  balances: Parameters<typeof book>[1],
  missing: "closing" | "none" = "closing",
) {
  const base = book(transactions, balances);
  for (const t of transactions) {
    for (const b of t.bookings)
      b.account.isCashAccount = b.account.id === "CHF";
  }
  const rates = await import("../../valuation/rate-lookups.server");
  vi.spyOn(rates, "getCurrencyExchangeRate").mockImplementation(
    async ({ date: day }) => {
      if (
        missing === "closing" &&
        day.getTime() === base.selection.to.getTime()
      )
        return null;
      return toMoney(day <= date ? "0.8" : "0.9");
    },
  );
  for (const account of base.baseAssetLiabilityAccounts) {
    if (account.currency === "CHF") {
      account.groupId = null;
      account.assetClassId = "PHYSICAL_CASH";
      continue;
    }
    account.trackingMethod = AccountTrackingMethod.TOTAL_PORTFOLIO_VALUE;
    account.isCashAccount = false;
  }
  base.explicitCounterparts = base.equityBookings.map((b) => ({
    transactionId: b.transactionId,
    accountId: "A",
    accountName: "A",
  }));
  return load(fiveYears(base));
}

type Report = Awaited<ReturnType<typeof tracked>>;
function checkUsd(
  report: Report,
  leaves: Record<string, number | null>,
  parent: number | null,
  complete = false,
) {
  const model = buildPeriodDisplay(report);
  for (const roots of Object.values(report.flowOfFunds.all.allocation)) {
    const seen = new Set<string>();
    function check(row: FundNode) {
      const id = row.target?.accountId;
      if (id) seen.add(id);
      const value = id ? leaves[id] : parent;
      expect(model.fundMovements("all", row).movement, row.id).toMatchObject({
        value,
        issue: complete
          ? undefined
          : value === null
            ? "unavailable"
            : "partial",
      });
      row.children.forEach(check);
    }
    check(
      roots.find(
        (r) => r.id === "group:group" || r.id === "asset-class:unclassified",
      )!,
    );
    expect(seen).toEqual(new Set(Object.keys(leaves)));
  }
}

const purchase = { id: "buy", bookings: [usd("A", 100), leg("CHF", -80)] };
const transfer = {
  id: "transfer",
  bookings: [usd("A", -50, transferDay), usd("B", 50, transferDay)],
};

describe("All Funds with tracked holdings", () => {
  it.each(["alone", "with purchase", "complete"])(
    "excludes a recorded USD statement gain (%s)",
    async (kind) => {
      const adjustment = {
        id: "adjust",
        bookings: [
          usd("A", 100),
          leg("GL", -100, date, EquityAccountSubtype.GAIN_LOSS, "USD"),
        ],
      };
      const mixed = kind === "with purchase";
      const complete = kind === "complete";
      const report = await tracked(
        mixed ? [adjustment, purchase] : [adjustment],
        mixed ? { A: [0, 200, "USD"], CHF: [80, 0] } : { A: [0, 100, "USD"] },
        complete ? "none" : "closing",
      );
      expect(report.stats.explicitGainLoss).toBe(80);
      expect(report.flowOfFunds.all).toMatchObject({
        movement: 0,
        valuation: complete ? 90 : 80,
        partial: !complete,
      });
      const value = mixed ? 16 : complete ? 0 : null;
      checkUsd(report, { A: value }, value, complete);
    },
  );

  it.each([1, -1])(
    "carries basis on both sides of a transfer (sign %i)",
    async (sign) => {
      const report = await tracked(
        [
          {
            id: "trade",
            bookings: [usd("A", 100 * sign), leg("CHF", -80 * sign)],
          },
          {
            id: "move",
            bookings: [
              usd("A", -50 * sign, transferDay),
              usd("B", 50 * sign, transferDay),
            ],
          },
        ],
        {
          A: [0, 50 * sign, "USD"],
          B: [0, 50 * sign, "USD"],
          CHF: [80 * sign, 0],
        },
      );
      checkUsd(report, { A: 8 * sign, B: 8 * sign }, 16 * sign);
      expect(report.flowOfFunds.all).toMatchObject({
        movement: 0,
        valuation: 0,
        allocationDifference: -80 * sign,
      });
    },
  );

  it.each([20, 40])(
    "counts a receipt closing opposite lots and opening a remainder exactly once (proceeds %i)",
    async (proceeds) => {
      const report = await tracked(
        [
          purchase,
          { id: "short", bookings: [usd("B", -20), leg("CHF", proceeds)] },
          transfer,
        ],
        { A: [0, 50, "USD"], B: [0, 30, "USD"], CHF: [80 - proceeds, 0] },
      );
      expect(report.stats.realizedGainLoss).toBe(proceeds === 20 ? 4 : 24);
      checkUsd(
        report,
        { A: 8, B: proceeds === 20 ? 4 : 0 },
        proceeds === 20 ? 12 : 8,
      );
    },
  );

  it("separates the sold and carried quantities of one posting", async () => {
    const report = await tracked(
      [
        purchase,
        {
          id: "mixed",
          bookings: [
            usd("A", -70, transferDay),
            usd("B", 50, transferDay),
            leg("CHF", 20, transferDay),
          ],
        },
      ],
      { A: [0, 30, "USD"], B: [0, 50, "USD"], CHF: [60, 0] },
    );
    expect(report.stats.realizedGainLoss).toBe(4);
    checkUsd(report, { A: 4, B: 8 }, 12);
  });

  it("keeps offsetting transfers at zero with full pricing", async () => {
    const report = await tracked(
      [transfer],
      { A: [100, 50, "USD"], B: [0, 50, "USD"] },
      "none",
    );
    checkUsd(report, { A: -8, B: 8 }, 0, true);
  });

  it("counts fallback executions once when neither account has transferable lots", async () => {
    const report = await tracked([transfer], {
      A: [0, -50, "USD"],
      B: [0, 50, "USD"],
    });
    checkUsd(report, { A: -9, B: 9 }, 0);
  });
});
