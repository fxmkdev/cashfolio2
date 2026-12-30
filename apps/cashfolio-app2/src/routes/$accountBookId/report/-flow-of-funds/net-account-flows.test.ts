import { describe, expect, it } from "vitest";
import { englishReportT } from "@/shared/reporting/report-test-support";
import { buildRibbons } from "./chart-model";
import { reserveFunds } from "./fixtures";

describe("Cash account flows", () => {
  const reserves = reserveFunds([
    { name: "A", inflows: 3000, outflows: 2000 },
    { name: "B", inflows: 500, outflows: 2900 },
    { name: "C", inflows: 500, outflows: 500 },
  ]);

  it.each(["exclude", "net", "gross"] as const)(
    "nets accounts independently with Gains/Losses set to %s",
    (mode) => {
      const graph = buildRibbons(reserves, mode, [], englishReportT);
      expect(
        graph.links.map(({ item, size }) => [
          item.label,
          item.direction,
          item.amount,
          size,
        ]),
      ).toEqual([
        ["Reserves", "inflows", 1000, 1000],
        ["Decrease", "inflows", 1400, 1400],
        ["Reserves", "outflows", 2400, 2400],
      ]);
      for (const [side, label, size] of [
        ["inflows", "A", 1000],
        ["outflows", "B", 2400],
      ] as const) {
        const focused = buildRibbons(
          reserves,
          mode,
          [side, "reserves"],
          englishReportT,
        );
        expect(focused.links).toMatchObject([
          { item: { label, direction: side, amount: size }, size },
        ]);
      }
      expect(graph.displayedChange).toBe(reserves.movement);
    },
  );

  it("keeps opposite directions across asset class and currency levels", () => {
    for (const [side, size] of [
      ["inflows", 1000],
      ["outflows", 2400],
    ] as const) {
      const graph = buildRibbons(
        reserves,
        "net",
        [side, "unclassified"],
        englishReportT,
        "assetClass",
      );
      expect(graph.focus).toMatchObject({
        label: "Unclassified",
        direction: side,
        amount: size,
      });
      expect(graph.links).toMatchObject([
        { item: { label: "CHF", direction: side }, size },
      ]);
      expect(graph.displayedChange).toBe(reserves.movement);
    }
  });

  it("keeps a fractional outflow even when both gross amounts round to the same value", () => {
    const data = reserveFunds([{ name: "D", inflows: 1.004, outflows: 1.005 }]);
    const graph = buildRibbons(
      data,
      "exclude",
      ["outflows", "reserves"],
      englishReportT,
    );
    expect(graph.links.find((l) => l.item.label === "D")).toMatchObject({
      size: 0.001,
      item: { amount: 0, direction: "outflows" },
    });
    expect(graph.rounded).toBe(true);
  });

  it("distinguishes full offsets from a period without transactions", () => {
    const data = reserveFunds([{ name: "C", inflows: 500, outflows: 500 }]);
    expect(buildRibbons(data, "exclude", [], englishReportT)).toMatchObject({
      links: [],
      netted: true,
      displayedChange: 0,
    });
  });
});
