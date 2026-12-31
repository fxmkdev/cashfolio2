import { describe, expect, it } from "vitest";
import { buildAssetClassTree, assetClassRowId } from "./asset-class-tree";
import { account, classes } from "./asset-class-test-fixtures";
import {
  calculateBalanceInReferenceCurrencyByGroupId,
  calculateReferenceCurrencyBalanceTotal,
} from "./reference-balance-aggregation";
import type { TreeRow } from "./rows";

describe("reference balance precision", () => {
  it("exposes exact totals only when all descendants use the reference currency", () => {
    const group = account("group", { nodeType: "accountGroup" });
    const leaves = [
      account("a", {
        balanceInReferenceCurrency: 1e15,
        exactReferenceBalance: "1000000000000000.004",
      }),
      account("b", {
        balanceInReferenceCurrency: -1e15,
        exactReferenceBalance: "-1000000000000000",
      }),
    ];
    function totals() {
      const rows = [group, ...leaves];
      const groups = calculateBalanceInReferenceCurrencyByGroupId(
        new Map([["group", leaves]]),
        rows,
      );
      return [
        groups.get("group")?.exactReferenceBalance,
        calculateReferenceCurrencyBalanceTotal(rows)?.exactReferenceBalance,
      ];
    }
    expect(totals()).toEqual(["0.004", "0.004"]);
    leaves.push(
      account("fx", { currency: "USD", balanceInReferenceCurrency: 0.001 }),
    );
    expect(totals()).toEqual([undefined, undefined]);
  });

  it.each([
    ["0", 0, "0.004"],
    ["0", null, undefined],
    ["0", 1, undefined],
    ["0.001", 0, undefined],
  ] as const)(
    "checks original %s and reference %s before treating foreign balances as zero",
    (exactBalance, balanceInReferenceCurrency, expected) => {
      const leaves = [
        account("cash", {
          balanceInReferenceCurrency: 0.004,
          exactReferenceBalance: "0.004",
        }),
        account("archived", {
          isActive: false,
          currency: "USD",
          balance: Number(exactBalance),
          exactBalance,
          balanceInReferenceCurrency,
        }),
      ];
      const rows = [...leaves, account("group", { nodeType: "accountGroup" })];
      const groups = calculateBalanceInReferenceCurrencyByGroupId(
        new Map([["group", leaves]]),
        rows,
      );
      expect(groups.get("group")?.exactReferenceBalance).toBe(expected);
      expect(
        calculateReferenceCurrencyBalanceTotal(rows)?.exactReferenceBalance,
      ).toBe(expected);
    },
  );

  it("retains the last fractional digit when accumulated account balances cancel", () => {
    const large = "1" + "0".repeat(37);
    const fraction = "0." + "0".repeat(29) + "1";
    const leaves = [large, fraction, "-" + large].map(
      (exactReferenceBalance, index) =>
        account(String(index), {
          exactReferenceBalance,
          balanceInReferenceCurrency: Number(exactReferenceBalance),
        }),
    );
    const rows = [...leaves, account("group", { nodeType: "accountGroup" })];
    const groups = calculateBalanceInReferenceCurrencyByGroupId(
      new Map([["group", leaves]]),
      rows,
    );
    expect(groups.get("group")?.exactReferenceBalance).toBe(fraction);
    expect(
      calculateReferenceCurrencyBalanceTotal(rows)?.exactReferenceBalance,
    ).toBe(fraction);
  });

  it("preserves cents through nested units/classes and independently of leaf order", () => {
    const source = [
      account("large", { currency: "USD", balanceInReferenceCurrency: 1e15 }),
      account("cent", {
        currency: "USD",
        balanceInReferenceCurrency: 0.01,
        isActive: false,
      }),
      account("offset", {
        assetClassId: "equities",
        currency: "EUR",
        balanceInReferenceCurrency: -1e15,
      }),
    ];
    const projected = buildAssetClassTree(source, classes);
    const children = new Map<string, TreeRow[]>();
    for (const row of projected)
      if (row.parentId)
        children.set(row.parentId, [
          ...(children.get(row.parentId) ?? []),
          row,
        ]);
    const aggregation = calculateBalanceInReferenceCurrencyByGroupId(
      children,
      projected,
    );
    expect(aggregation.get(assetClassRowId("equities"))).toEqual({
      sum: 0.01,
      hasAccountDescendants: true,
      hasMissingReferenceBalance: false,
    });
    for (const rows of [source, [...source].reverse(), projected])
      expect(
        calculateReferenceCurrencyBalanceTotal(rows)
          ?.balanceInReferenceCurrency,
      ).toBe(0.01);
  });

  it("withholds incomplete totals, ignores headings, and preserves empty totals", () => {
    expect(
      calculateReferenceCurrencyBalanceTotal([
        account("missing", { balanceInReferenceCurrency: null }),
      ]),
    ).toBeNull();
    expect(
      calculateReferenceCurrencyBalanceTotal([
        account("group", {
          nodeType: "accountGroup",
          balanceInReferenceCurrency: 100,
        }),
        account("leaf", { balanceInReferenceCurrency: 0.1 }),
        account("other", { balanceInReferenceCurrency: 0.2 }),
      ])?.balanceInReferenceCurrency,
    ).toBe(0.3);
    expect(
      calculateReferenceCurrencyBalanceTotal([])?.balanceInReferenceCurrency,
    ).toBe(0);
  });
});
