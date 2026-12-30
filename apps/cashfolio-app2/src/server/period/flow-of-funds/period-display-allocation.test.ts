import { afterEach, describe, expect, it, vi } from "vitest";
import { toMoney } from "../../../shared/money";
import { buildPeriodDisplay } from "../../../shared/reporting/period-display";
import type { FundNode } from "../../../shared/reporting/flow-of-funds";
import {
  book,
  date,
  expense,
  income,
  fiveYears,
  leg,
  load,
} from "./report.test-support";

afterEach(() => vi.restoreAllMocks());

async function missingRate(currency: string, missingDate: Date) {
  const rates = await import("../../valuation/rate-lookups.server");
  vi.spyOn(rates, "getCurrencyExchangeRate").mockImplementation(
    async ({ sourceCurrency, date: day }) => {
      if (
        sourceCurrency === currency &&
        day.getTime() === missingDate.getTime()
      )
        return null;
      return toMoney(
        sourceCurrency === "USD"
          ? day.getUTCFullYear() === 2021
            ? "0.8"
            : "0.9"
          : 1,
      );
    },
  );
}

function nodes(roots: FundNode[]): FundNode[] {
  return roots.flatMap((root) => [root, ...nodes(root.children)]);
}

describe("multi-year allocation movements", () => {
  it.each([false, true])(
    "excludes an unpriced holding purchase from the separated movement (additional priced purchase %s)",
    async (mixed) => {
      await missingRate("USD", date);
      const purchases = [date, ...(mixed ? [new Date("2026-02-11")] : [])].map(
        (day, i) => ({
          id: "purchase" + i,
          bookings: [leg("USD", 100, day, null, "USD"), leg("CHF", -80, day)],
        }),
      );
      const paid = mixed ? 160 : 80;
      const base = fiveYears(
        book(purchases, {
          USD: [0, mixed ? 200 : 100, "USD"],
          CHF: [paid, 0],
        }),
      );
      const report = await load(base);
      const { all } = report.flowOfFunds;
      const model = buildPeriodDisplay(report);
      expect(model.flow("gainsLosses")).toMatchObject(
        mixed
          ? { value: 2, issue: "partial" }
          : { value: null, issue: "unavailable" },
      );
      expect(all).toMatchObject({
        opening: paid,
        closing: mixed ? 180 : 90,
        valuation: mixed ? 10 : 0,
        movement: 0,
        partial: true,
        allocationDifference: 10,
        difference: 10,
      });
      expect(model.fundMovements("all", all).movement).toMatchObject({
        value: 0,
        issue: undefined,
      });
      for (const roots of Object.values(all.allocation)) {
        const rows = nodes(roots);
        expect(rows.map((n) => n.id)).toContain("account:USD");
        for (const row of rows) {
          const ids = nodes([row]).map((n) => n.id);
          const hasUsd = ids.includes("account:USD");
          const hasChf = ids.includes("account:CHF");
          expect(row.movement).toBe(
            hasUsd ? (hasChf ? 10 : 90 + (mixed ? 80 : 0)) : -paid,
          );
          expect(model.fundMovements("all", row).movement).toMatchObject(
            hasUsd && hasChf
              ? { value: -16, issue: "partial" }
              : !hasUsd
                ? { value: -paid / 5, issue: undefined }
                : mixed
                  ? { value: 16, issue: "partial" }
                  : { value: null, issue: "unavailable" },
          );
        }
      }
    },
  );

  it("retains priced offsets beside a missing boundary but excludes idle accounts", async () => {
    const base = fiveYears(
      book(
        [
          {
            id: "deposit",
            bookings: [leg("Bank", 50), leg("Salary", -50, date, income)],
          },
          {
            id: "withdrawal",
            bookings: [leg("Bank", -50), leg("Tax", 50, date, expense)],
          },
        ],
        { Bank: [0, 0], Missing: [100, 0, "USD"], Idle: [0, 0] },
      ),
    );
    await missingRate("USD", base.selection.initialHoldingDate);
    const report = await load(base);
    const model = buildPeriodDisplay(report);
    for (const roots of Object.values(report.flowOfFunds.all.allocation)) {
      const rows = nodes(roots);
      expect(rows.map((n) => n.id)).toEqual(
        expect.arrayContaining(["account:Bank", "account:Missing"]),
      );
      expect(rows.map((n) => n.id)).not.toContain("account:Idle");
      for (const row of rows) {
        const ids = nodes([row]).map((n) => n.id);
        const priced = ids.includes("account:Bank");
        const missing = ids.includes("account:Missing");
        expect(model.fundMovements("all", row).movement).toMatchObject({
          value: priced ? 0 : null,
          issue: missing ? (priced ? "partial" : "unavailable") : undefined,
        });
      }
    }
  });

  it.each([false, true])(
    "preserves an unpriced withdrawal alongside priced withdrawals (%s)",
    async (mixed) => {
      await missingRate("USD", date);
      const otherDay = new Date("2026-02-11");
      const transactions = [
        {
          id: "withdrawal",
          bookings: [
            leg("USD", mixed ? -80 : -100, date, null, "USD"),
            leg("Rent", mixed ? 80 : 100, date, expense, "USD"),
          ],
        },
      ];
      if (mixed)
        transactions.push({
          id: "priced",
          bookings: [
            leg("USD", -20, otherDay, null, "USD"),
            leg("Rent", 20, otherDay, expense, "USD"),
          ],
        });
      const report = await load(
        fiveYears(book(transactions, { USD: [100, 0, "USD"] })),
      );
      const model = buildPeriodDisplay(report);
      const { cash, all } = report.flowOfFunds;
      const expected = mixed
        ? { value: -3.6, issue: "partial" }
        : { value: null, issue: "unavailable" };
      expect(cash).toMatchObject({
        opening: 80,
        closing: 0,
        movement: mixed ? -18 : 0,
        valuation: 0,
        difference: mixed ? -62 : -80,
        partial: true,
      });
      expect(model.flow("cashFlow", "account:USD")).toMatchObject(expected);
      for (const roots of Object.values(cash.allocation)) {
        expect(nodes(roots).map((n) => n.id)).toContain("account:USD");
        for (const n of nodes(roots)) {
          expect(model.fundMovements("cash", n).movement).toMatchObject(
            expected,
          );
          expect(n.movement).toBe(mixed ? -18 : 0);
        }
      }
      for (const roots of Object.values(all.allocation))
        for (const n of nodes(roots))
          expect(model.fundMovements("all", n).movement).toMatchObject(
            expected,
          );
    },
  );

  it("counts valued offsetting cash postings even when the movement rounds to zero", async () => {
    await missingRate("USD", date);
    const posted = new Date("2026-02-11");
    const transactions = [date, posted, posted].map((day, i) => {
      const amount = i === 1 ? 25 : -25;
      return {
        id: String(i),
        bookings: [
          leg("USD", amount, day, null, "USD"),
          leg("Tax", -amount, day, expense, "USD"),
        ],
      };
    });
    const report = await load(
      fiveYears(book(transactions, { USD: [25, 0, "USD"] })),
    );
    const model = buildPeriodDisplay(report);
    for (const roots of Object.values(report.flowOfFunds.cash.allocation)) {
      for (const n of nodes(roots))
        expect(model.fundMovements("cash", n).movement).toMatchObject({
          value: 0,
          issue: "partial",
        });
    }
  });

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
      const { all } = report.flowOfFunds;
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

  it("retains missing-only all-funds rows with a zero converted subtotal", async () => {
    const base = fiveYears(book([], { USD: [100, 0, "USD"] }));
    await missingRate("USD", base.selection.initialHoldingDate);
    const report = await load(base);
    const model = buildPeriodDisplay(report);
    for (const roots of Object.values(report.flowOfFunds.all.allocation)) {
      const rows = nodes(roots);
      expect(rows.map((n) => n.id)).toContain("account:USD");
      for (const node of rows)
        expect(model.fundMovements("all", node).movement).toMatchObject({
          total: 0,
          value: null,
          issue: "unavailable",
        });
    }
  });

  it("keeps a priced fee separate from unpriced internal exchange legs", async () => {
    await missingRate("EUR", date);
    const report = await load(
      fiveYears(
        book(
          [
            {
              id: "separate-fee",
              bookings: [
                leg("CHF", -60),
                leg("EUR", -40, date, null, "EUR"),
                leg("GBP", 100, date, null, "GBP"),
                leg("USD", -2, date, null, "USD"),
                leg("Fee", 2, date, expense, "USD"),
              ],
            },
          ],
          {
            CHF: [60, 0],
            EUR: [40, 0, "EUR"],
            GBP: [0, 100, "GBP"],
            USD: [100, 98, "USD"],
          },
        ),
      ),
    );
    const model = buildPeriodDisplay(report);
    const { cash } = report.flowOfFunds;
    expect(cash).toMatchObject({
      partial: true,
      movement: -1.8,
      valuation: 10,
      change: 8.2,
      difference: 0,
    });
    expect(model.flow("cashFlow", "account:USD")).toMatchObject({
      value: -0.36,
      issue: undefined,
    });
    expect(model.flow("cashFlow")).toMatchObject({
      value: -0.36,
      issue: undefined,
    });
    for (const roots of Object.values(cash.sources)) {
      const fee = roots.find((n) => n.id === "account:Fee")!;
      for (const row of [cash, fee]) {
        expect(model.fundMovements("cash", row)).toMatchObject({
          inflows: { value: 0, issue: undefined },
          outflows: { value: 0.36, issue: undefined },
          movement: { value: -0.36, issue: undefined },
        });
      }
    }
    for (const roots of Object.values(cash.allocation)) {
      const rows = nodes(roots);
      for (const id of ["CHF", "EUR", "GBP"]) {
        expect(model.flow("cashFlow", "account:" + id)).toMatchObject({
          value: 0,
          issue: undefined,
        });
        const account = rows.find((n) => n.id === "account:" + id)!;
        expect(model.fundMovements("cash", account).movement.value).toBeNull();
      }
      const paid = rows.find((n) => n.id === "account:USD")!;
      expect(model.fundMovements("cash", paid).movement).toMatchObject({
        value: -0.36,
        issue: undefined,
      });
      expect(model.fundMovements("cash", roots[0]!).movement).toMatchObject({
        value: -0.36,
        issue: "partial",
      });
    }
  });
});
