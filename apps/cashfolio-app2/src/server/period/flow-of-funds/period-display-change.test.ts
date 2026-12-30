import { afterEach, describe, expect, it, vi } from "vitest";
import { buildPeriodDisplay } from "../../../shared/reporting/period-display";
import {
  book,
  leg,
  date,
  income,
  expense,
  fiveYears,
  load,
} from "./report.test-support";
import { missingRate, nodes } from "./period-display.test-support";

afterEach(() => vi.restoreAllMocks());

describe("scoped change and valuation availability", () => {
  it.each(["opening", "closing"] as const)(
    "keeps a missing %s balance distinct from a priced allocation sibling",
    async (boundary) => {
      const opening = boundary === "opening";
      const amount = opening ? 50 : -50;
      const base = fiveYears(
        book(
          [
            {
              id: "priced",
              bookings: [
                leg("Priced", amount, date, null, "USD"),
                leg(
                  "Category",
                  -amount,
                  date,
                  opening ? income : expense,
                  "USD",
                ),
              ],
            },
          ],
          {
            Missing: [100, 100, "USD"],
            Priced: opening ? [0, 50, "USD"] : [50, 0, "USD"],
          },
        ),
      );
      await missingRate(
        "USD",
        opening ? base.selection.initialHoldingDate : base.selection.to,
      );
      const report = await load(base);
      const model = buildPeriodDisplay(report);
      const { all, cash } = report.flowOfFunds;
      const missing = { value: null, issue: "unavailable" };
      const totals = {
        valuation: { value: opening ? 0 : 1, issue: "partial" },
        change: { value: opening ? 9 : -8, issue: "partial" },
      };
      expect(model.fundMovements("cash", cash)).toMatchObject(totals);
      for (const grouping of ["accountStructure", "assetClass"] as const) {
        for (const n of nodes(cash.allocation[grouping])) {
          const figures = model.fundMovements("cash", n);
          if (n.id === "account:Missing")
            expect(figures).toMatchObject({
              valuation: missing,
              change: missing,
            });
          else if (n.id === "account:Priced")
            expect(figures).toMatchObject({
              valuation: { value: opening ? 0 : 1, issue: undefined },
              change: { value: opening ? 9 : -8, issue: undefined },
            });
          else expect(figures).toMatchObject(totals);
        }
        const wrapper = cash.sources[grouping].find(
          (n) => n.id === "valuation",
        )!;
        expect(model.fundMovements("cash", wrapper)).toMatchObject({
          valuation: totals.valuation,
          change: totals.valuation,
        });
        for (const parent of nodes(wrapper.children).filter(
          (n) => n.children.length,
        )) {
          expect(model.fundMovements("cash", parent)).toMatchObject({
            valuation: totals.valuation,
            change: totals.valuation,
          });
        }
        const unpriced = nodes(wrapper.children).find(
          (n) => n.id === "account:Missing",
        )!;
        expect(model.fundMovements("cash", unpriced)).toMatchObject({
          valuation: missing,
          change: missing,
        });
      }
      expect(all.partial).toBe(true);
      expect(model.fundMovements("all", all).movement).toMatchObject({
        value: opening ? 9 : -9,
        issue: undefined,
      });
      for (const roots of Object.values(all.allocation)) {
        const rows = nodes(roots);
        expect(rows.map((n) => n.id)).toEqual(
          expect.arrayContaining(["account:Missing", "account:Priced"]),
        );
        for (const n of rows) {
          const figure = model.fundMovements("all", n).movement;
          if (n.id === "account:Missing")
            expect(figure).toMatchObject({
              value: null,
              issue: "unavailable",
              total: 0,
            });
          else
            expect(figure).toMatchObject({
              value: opening ? 9 : -9,
              issue: n.id === "account:Priced" ? undefined : "partial",
            });
        }
      }
    },
  );

  it("does not treat an idle zero or no external flow as a priced change", async () => {
    const base = fiveYears(
      book([], { Missing: [100, 100, "USD"], Empty: [0, 0] }),
    );
    await missingRate("USD", base.selection.to);
    const report = await load(base);
    const cash = report.flowOfFunds.cash;
    const model = buildPeriodDisplay(report);
    const missing = { value: null, issue: "unavailable" };
    expect(model.fundMovements("cash", cash)).toMatchObject({
      movement: { value: 0, issue: undefined },
      valuation: missing,
      change: missing,
    });
    for (const roots of Object.values(cash.allocation))
      for (const node of nodes(roots))
        expect(model.fundMovements("cash", node)).toMatchObject({
          valuation: missing,
          change: missing,
        });
  });
  it.each([false, true])(
    "combines unpriced withdrawals with independently priced idle cash (%s)",
    async (idle) => {
      await missingRate("USD", date);
      const report = await load(
        fiveYears(
          book(
            [
              {
                id: "missing",
                bookings: [
                  leg("USD", -100, date, null, "USD"),
                  leg("Rent", 100, date, expense, "USD"),
                ],
              },
            ],
            {
              USD: [100, 0, "USD"],
              Idle: idle ? [100, 100, "USD"] : [0, 0, "USD"],
            },
          ),
        ),
      );
      const model = buildPeriodDisplay(report);
      const cash = report.flowOfFunds.cash;
      const missing = { value: null, issue: "unavailable" };
      const subtotal = idle
        ? { value: 2, issue: "partial", total: 10 }
        : missing;
      expect(model.fundMovements("cash", cash)).toMatchObject({
        movement: missing,
        valuation: subtotal,
        change: subtotal,
      });
      expect(cash).toMatchObject({
        movement: 0,
        valuation: idle ? 10 : 0,
        change: idle ? 10 : 0,
        difference: -80,
      });
      for (const grouping of ["accountStructure", "assetClass"] as const) {
        for (const node of nodes(cash.allocation[grouping])) {
          const amount =
            node.id === "account:USD"
              ? missing
              : node.id === "account:Idle"
                ? { value: 2, issue: undefined }
                : subtotal;
          expect(model.fundMovements("cash", node), node.id).toMatchObject({
            change: amount,
            valuation: amount,
          });
        }
        for (const node of nodes(
          cash.sources[grouping].filter((n) => n.id === "valuation"),
        )) {
          const amount =
            node.id === "account:USD"
              ? missing
              : node.id === "account:Idle"
                ? { value: 2, issue: undefined }
                : subtotal;
          expect(model.fundMovements("cash", node), node.id).toMatchObject({
            change: amount,
            valuation: amount,
          });
        }
      }
    },
  );
  it("adds priced cash components before rounding, independently of reconciliation", async () => {
    await missingRate("USD", date);
    const report = await load(
      fiveYears(
        book(
          [
            {
              id: "missing",
              bookings: [
                leg("USD", -100, date, null, "USD"),
                leg("Rent", 100, date, expense, "USD"),
              ],
            },
            {
              id: "small",
              bookings: [
                leg("Bank", 0.004),
                leg("Interest", -0.004, date, income),
              ],
            },
          ],
          { USD: [100, 0, "USD"], Idle: [0.04, 0.04, "USD"], Bank: [0, 0.004] },
        ),
      ),
    );
    const cash = report.flowOfFunds.cash;
    expect(cash).toMatchObject({
      movement: 0,
      valuation: 0,
      change: 0,
      availableChange: 0.01,
    });
    const model = buildPeriodDisplay(report, "total");
    expect(model.fundMovements("cash", cash)).toMatchObject({
      movement: { value: 0, issue: "partial" },
      valuation: { value: 0, issue: "partial" },
      change: { value: 0.01, issue: "partial" },
    });
    expect(
      model.fundMovements("cash", cash.allocation.accountStructure[0]).change,
    ).toMatchObject({ value: 0.01, issue: "partial" });
  });
});
