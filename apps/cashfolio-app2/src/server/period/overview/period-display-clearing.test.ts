import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FundNode } from "../../../shared/reporting/flow-of-funds";
import { buildPeriodDisplay } from "../../../shared/reporting/period-display";
import { cleanupOverview } from "./period-overview.test-support";
import {
  before,
  clearing,
  closing,
  leg,
  move,
  posted,
  prepareClearingSnapshot,
  snapshot,
  trade,
} from "./period-display-clearing.test-support";

type Report = Awaited<ReturnType<typeof snapshot>>;
type Figure = [number | null, ("partial" | "unavailable")?];
function checkAllocation(
  report: Report,
  amounts: Record<string, Figure>,
  parent: Figure,
  accountGroup = parent,
  currencyGroup = parent,
  checkChange = false,
) {
  const display = buildPeriodDisplay(report);
  for (const roots of Object.values(report.flowOfFunds.all.allocation)) {
    const seen = new Set<string>();
    function check(node: FundNode): string[] {
      const ids = node.target
        ? [node.target.accountId]
        : node.children.flatMap(check);
      ids.forEach((id) => seen.add(id));
      const [value, issue] =
        ids.length === 1
          ? amounts[ids[0]!]!
          : ids.includes(clearing)
            ? ids.includes("CHF")
              ? parent
              : currencyGroup
            : accountGroup;
      expect(
        display.fundMovements("all", node).movement,
        node.id,
      ).toMatchObject({ value, issue });
      if (checkChange) {
        expect(node.change).toBe(0);
        expect(
          display.fundMovements("all", node).change,
          node.id,
        ).toMatchObject({ value, issue });
      }
      return ids;
    }
    roots.forEach(check);
    expect(seen).toEqual(new Set(Object.keys(amounts)));
  }
}

describe("multi-year clearing at the report snapshot boundary", () => {
  beforeEach(prepareClearingSnapshot);
  afterEach(cleanupOverview);

  it("retains sender basis and the priced clearing posting without a closing quote", async () => {
    const report = await snapshot([leg("send", "A", -50)], closing);
    expect(report.flowOfFunds.all).toMatchObject({
      opening: 80,
      closing: 0,
      movement: 0,
      valuation: 0,
      difference: -80,
    });
    checkAllocation(
      report,
      { A: [-8, "partial"], [clearing]: [9, "partial"] },
      [1, "partial"],
      undefined,
      undefined,
      true,
    );
  });
  it("combines signed sub-cent partial changes before rounding", async () => {
    const report = await snapshot([leg("send", "A", -0.03)], closing);
    const model = buildPeriodDisplay(report, "total");
    const group = report.flowOfFunds.all.allocation.assetClass[0];
    expect(group.change).toBe(0);
    expect(model.fundMovements("all", group).change).toMatchObject({
      value: 0,
      issue: "partial",
    });
    function leaves(n: FundNode): number[] {
      return n.children.length
        ? n.children.flatMap(leaves)
        : [model.fundMovements("all", n).change.total];
    }
    expect(leaves(group)).toEqual(expect.arrayContaining([-0.02, 0.03]));
  });
  it("marks the sender and clearing unavailable when only the posting quote is missing", async () => {
    const report = await snapshot([leg("send", "A", -50)], posted);
    expect(report.flowOfFunds.all).toMatchObject({
      opening: 80,
      closing: 90,
      movement: 0,
      valuation: 10,
      difference: 0,
    });
    expect(report.skippedBookingsCount).toBe(1);
    checkAllocation(
      report,
      { A: [null, "unavailable"], [clearing]: [null, "unavailable"] },
      [null, "unavailable"],
    );
  });
  it("keeps the fully valued balance residuals and zero net complete", async () => {
    const report = await snapshot([leg("send", "A", -50)]);
    checkAllocation(report, { A: [-9], [clearing]: [9] }, [0]);
  });

  it("does not turn category attribution into an unposted account movement", async () => {
    const expense = {
      ...leg("expense-leg", "expense", 50),
      account: { type: "EQUITY", equityAccountSubtype: null },
      transaction: { bookings: [{ accountId: "B" }] },
    };
    const report = await snapshot([expense], posted, {});
    checkAllocation(report, { [clearing]: [null, "unavailable"] }, [
      null,
      "unavailable",
    ]);
  });
  it("does not replay pre-period pending postings", async () => {
    const report = await snapshot(
      [leg("older", "A", -30, before), leg("current", "A", -50)],
      closing,
    );
    checkAllocation(
      report,
      { A: [-8, "partial"], [clearing]: [9, "partial"] },
      [1, "partial"],
    );
  });
  it("uses the posted account for credit-first clearing without assuming an outgoing leg", async () => {
    const report = await snapshot([leg("credit", "B", 50)], closing, {});
    checkAllocation(
      report,
      { B: [9, "partial"], [clearing]: [-9, "partial"] },
      [0, "partial"],
    );
  });
  it("applies a completed transfer before a later pending withdrawal from the same account", async () => {
    const received = new Date("2026-01-10");
    const report = await snapshot(
      [leg("pending", "B", -25)],
      closing,
      { A: 100 },
      [[leg("from", "A", -50, received), leg("to", "B", 50, received)]],
    );
    checkAllocation(
      report,
      { A: [-8, "partial"], B: [4, "partial"], [clearing]: [4.5, "partial"] },
      [0.5, "partial"],
      [-4, "partial"],
    );
  });
  it.each([
    ["2026-12-28", 8],
    ["2026-12-30", 9],
  ] as const)(
    "spends each lot once when the settled transfer posts on %s",
    async (day, received) => {
      const report = await snapshot(
        [leg("pending", "A", -50, new Date("2026-12-29"))],
        closing,
        {},
        [
          trade("first", "A", 50, 40, "2026-01-10"),
          trade("second", "A", 50, 45, "2026-02-10"),
          move("A", "B", 50, day),
        ],
      );
      expect(report.flowOfFunds.all).toMatchObject({
        movement: 0,
        valuation: 0,
        difference: -85,
      });
      checkAllocation(
        report,
        {
          A: [0, "partial"],
          B: [received, "partial"],
          CHF: [-17],
          [clearing]: [9, "partial"],
        },
        [received - 8, "partial"],
        [received - 17, "partial"],
        [received + 9, "partial"],
      );
    },
  );
  it.each([1, -1])(
    "carries the projected remainder onward after closing opposite lots (sign %i)",
    async (sign) => {
      const report = await snapshot(
        [leg("pending", "A", -50 * sign, new Date("2026-12-27"))],
        closing,
        {},
        [
          trade("first", "A", 50 * sign, 40 * sign, "2026-01-10"),
          trade("second", "A", 50 * sign, 45 * sign, "2026-02-10"),
          trade("opposite", "B", -20 * sign, -20 * sign, "2026-03-10"),
          move("A", "B", 50 * sign, "2026-12-28"),
          move("B", "C", 20 * sign, "2026-12-30"),
        ],
      );
      // Canonical FIFO still closes 20 at 0.8. Only the display carries 0.9.
      expect(report.stats.realizedGainLoss).toBe(4 * sign);
      checkAllocation(
        report,
        {
          A: [0, "partial"],
          B: [1.4 * sign, "partial"],
          C: [3.6 * sign, "partial"],
          CHF: [-13 * sign],
          [clearing]: [9 * sign, "partial"],
        },
        [sign, "partial"],
        [-8 * sign, "partial"],
        [14 * sign, "partial"],
      );
    },
  );
  it("uses market fallback when the pending debit already spent the only lot", async () => {
    const report = await snapshot(
      [leg("pending", "A", -50)],
      closing,
      { A: 50 },
      [move("A", "B", 50, "2026-12-30")],
    );
    checkAllocation(
      report,
      {
        A: [-17, "partial"],
        B: [9, "partial"],
        [clearing]: [9, "partial"],
      },
      [1, "partial"],
      [-8, "partial"],
    );
  });
  it("carries a pending credit into a transfer that has no market fallback quote", async () => {
    const report = await snapshot([leg("pending", "A", 50)], closing, {}, [
      move("A", "B", 50, "2026-12-31"),
    ]);
    checkAllocation(
      report,
      {
        A: [0, "partial"],
        B: [9, "partial"],
        [clearing]: [-9, "partial"],
      },
      [0, "partial"],
      [9, "partial"],
    );
  });
  it("reserves the first lot in transit before a pending posting and a later receipt", async () => {
    const report = await snapshot(
      [leg("pending", "A", -50)],
      closing,
      { A: 50 },
      [
        trade("second", "A", 50, 45, "2026-01-10"),
        [
          leg("debit", "A", -50, new Date("2026-02-10")),
          leg("credit", "B", 50, new Date("2026-02-14")),
        ],
      ],
    );
    checkAllocation(
      report,
      {
        A: [-8, "partial"],
        B: [8, "partial"],
        CHF: [-9],
        [clearing]: [9, "partial"],
      },
      [0, "partial"],
      [-9, "partial"],
      [9, "partial"],
    );
  });
  it("retains a priced zero for clearing when posted legs offset", async () => {
    const report = await snapshot([
      leg("debit", "A", -50),
      leg("credit", "A", 50),
    ]);
    checkAllocation(report, { A: [0], [clearing]: [0] }, [0]);
  });
  it("retains offsetting posted amounts alongside an unpriced leg", async () => {
    const priced = new Date("2026-01-12");
    const report = await snapshot(
      [
        leg("out", "A", -20, priced),
        leg("in", "A", 20, priced),
        leg("missing", "A", -50),
      ],
      posted,
    );
    checkAllocation(report, { A: [0, "partial"], [clearing]: [0, "partial"] }, [
      0,
      "partial",
    ]);
  });
  it("replays a transfer completed in range through holdings and releases opening clearing once", async () => {
    const report = await snapshot([], closing, { B: 100 }, [
      [leg("first", "A", -50, before), leg("received", "B", 50)],
    ]);
    expect(report.stats.realizedGainLoss).toBe(0);
    checkAllocation(report, { B: [8, "partial"], [clearing]: [-8] }, [
      0,
      "partial",
    ]);
  });
});
