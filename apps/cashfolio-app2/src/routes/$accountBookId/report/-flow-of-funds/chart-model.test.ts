import { describe, it, expect } from "vitest";
import { buildRibbons, drill } from "./chart-model";
import { exampleFunds } from "./fixtures";

describe("funds chart", () => {
  it("balances the hub and preserves opposite branches on drill-down", () => {
    const data = exampleFunds(false);
    for (const include of [true, false]) {
      const { links, displayedChange } = buildRibbons(data, include, {
        inflows: ["income"],
        outflows: [],
      });
      expect(displayedChange).toBe(include ? 4200 : 2500);
      expect(links.some((l) => l.label === "Salary")).toBe(true);
      expect(links.some((l) => l.label === "Housing")).toBe(true);
      expect(links.some((l) => l.valuation)).toBe(include);
      expect(
        links.reduce((a, l) => a + (l.from === "funds" ? l.size : -l.size), 0),
      ).toBe(0);
      expect(
        drill(data.sources, ["income", "deleted"]).ancestors.map((n) => n.id),
      ).toEqual(["income"]);
    }
  });
  it("separates directions even for one counterpart and balances negative change", () => {
    const data = exampleFunds(false);
    data.sources = [{ ...data.sources[0]!, inflows: 10, outflows: 25 }];
    const { links } = buildRibbons(data, false, { inflows: [], outflows: [] });
    expect(links[0]?.from).not.toBe(links[1]?.to);
    expect(links[2]).toMatchObject({
      label: "Decrease",
      size: 15,
      to: "funds",
    });
  });
});
