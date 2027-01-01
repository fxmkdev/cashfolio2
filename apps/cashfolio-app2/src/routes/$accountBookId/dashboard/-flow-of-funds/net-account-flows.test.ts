import { describe, expect, it } from "vitest";
import { englishReportT } from "@/shared/reporting/report-test-support";
import { buildRibbons } from "./chart-model";
import { reserveFunds } from "./fixtures";

const empty = { inflows: [], outflows: [] };

describe("Cash account flows", () => {
  const reserves = reserveFunds([
    { name: "A", inflows: 3000, outflows: 2000 },
    { name: "B", inflows: 500, outflows: 2900 },
    { name: "C", inflows: 500, outflows: 500 },
  ]);

  it.each(["exclude", "net", "gross"] as const)(
    "nets accounts independently with Gains/Losses set to %s",
    (mode) => {
      const paths = { inflows: ["reserves"], outflows: ["reserves"] };
      const graph = buildRibbons(reserves, mode, paths, englishReportT);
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
        ["A", "inflows", 1000, 1000],
        ["B", "outflows", 2400, 2400],
      ]);
      expect(graph.displayedChange).toBe(reserves.movement);
    },
  );

  it("keeps opposite directions across asset class and currency levels", () => {
    const paths = { inflows: ["unclassified"], outflows: ["unclassified"] };
    const graph = buildRibbons(
      reserves,
      "net",
      paths,
      englishReportT,
      1200,
      "assetClass",
    );
    for (const label of ["Unclassified", "CHF"]) {
      expect(
        graph.links.filter((l) => l.item.label === label).map((l) => l.size),
      ).toEqual([1000, 2400]);
    }
    expect(graph.displayedChange).toBe(reserves.movement);
  });

  it("keeps a fractional outflow even when both gross amounts round to the same value", () => {
    const data = reserveFunds([{ name: "D", inflows: 1.004, outflows: 1.005 }]);
    const graph = buildRibbons(
      data,
      "exclude",
      { ...empty, outflows: ["reserves"] },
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
    expect(buildRibbons(data, "exclude", empty, englishReportT)).toMatchObject({
      links: [],
      netted: true,
      displayedChange: 0,
    });
  });
});
