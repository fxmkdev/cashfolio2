import { describe, it, expect } from "vitest";
import {
  buildRibbons,
  drill,
  type FlowGraph,
  type FlowPaths,
} from "./chart-model";
import { back, navigateGroup } from "./flow-navigation";
import { exampleFunds } from "./fixtures";

const empty = { inflows: [], outflows: [] };
const both = { inflows: ["income"], outflows: ["housing"] };
const focused = { ...both, focus: ["outflows", "housing", "utilities"] };

function byName(graph: FlowGraph, label: string) {
  return Array.from(graph.items.values()).find((i) => i.label === label)!;
}

function checkConservation({ links }: FlowGraph) {
  for (const id of new Set(links.flatMap((l) => [l.from, l.to]))) {
    const arriving = links.filter((l) => l.to === id);
    const departing = links.filter((l) => l.from === id);
    if (arriving.length && departing.length)
      expect(arriving.reduce((a, l) => a + l.size, 0)).toBeCloseTo(
        departing.reduce((a, l) => a + l.size, 0),
        10,
      );
  }
}

describe("Sources & Uses", () => {
  it("adds stages outside the original links without moving, dropping or counting a parent again", () => {
    for (const cash of [true, false])
      for (const include of [true, false]) {
        const data = exampleFunds(cash);
        const overview = buildRibbons(data, include, empty);
        const chart = buildRibbons(data, include, both);
        const endpoints = ({ links }: FlowGraph) =>
          links
            .filter((l) => l.from === "funds" || l.to === "funds")
            .map(({ from, to, size }) => [from, to, size]);
        expect(endpoints(chart)).toEqual(endpoints(overview));
        expect(chart.displayedChange).toBe(
          include ? data.change : data.movement,
        );
        expect(chart.links.some((l) => l.item.valuation)).toBe(include);
        expect(byName(chart, "Housing")).toMatchObject({
          expanded: true,
          amount: 1900,
        });
        expect(byName(chart, "Food").selected).toBe(false);
        expect(chart.links.find((l) => l.item.label === "Rent")?.from).toBe(
          byName(chart, "Housing").id,
        );
        expect(chart.links.find((l) => l.item.label === "Salary")?.to).toBe(
          byName(chart, "Income").id,
        );
        checkConservation(chart);
      }
  });

  it("preserves both overview paths through deep focus, resize and Up", () => {
    const data = exampleFunds(false);
    const overview = buildRibbons(data, true, both);
    const paths = navigateGroup(
      both,
      overview,
      byName(overview, "Utilities"),
      1200,
    );
    expect(paths).toEqual(focused);
    const wide = buildRibbons(data, true, paths);
    expect(byName(wide, "Housing")).toBeDefined();
    expect(byName(wide, "Rent")).toBeDefined();
    expect(byName(wide, "Income")).toBeUndefined();
    expect(byName(wide, "Increase")).toBeUndefined();
    checkConservation(wide);
    expect(back(paths, wide)).toEqual({ ...both, focus: [] });
    const narrow = buildRibbons(data, true, paths, 340);
    expect(byName(narrow, "Housing")).toBeUndefined();
    expect(byName(narrow, "Electricity")).toBeDefined();
    expect(back(paths, narrow).focus).toEqual(["outflows", "housing"]);
  });

  it("opens focus when a new column cannot fit and collapses one side independently", () => {
    const data = exampleFunds(false);
    const chart = buildRibbons(data, true, both);
    expect(navigateGroup(both, chart, byName(chart, "Income"), 1100)).toEqual({
      ...both,
      inflows: [],
      focus: [],
    });
    const single: FlowPaths = { ...empty, outflows: ["housing"] };
    const medium = buildRibbons(data, true, single, 820);
    const focus = navigateGroup(single, medium, byName(medium, "Income"), 820);
    expect(focus).toEqual({ ...single, focus: ["inflows", "income"] });
    const small = buildRibbons(data, true, empty, 400);
    expect(
      navigateGroup(empty, small, byName(small, "Income"), 400).focus,
    ).toEqual(["inflows", "income"]);
  });

  it("ignores stale and hidden groups without losing the stored paths", () => {
    const data = exampleFunds(false);
    const paths = {
      inflows: ["valuation"],
      outflows: ["missing"],
      focus: ["inflows", "valuation"],
    };
    const chart = buildRibbons(data, false, paths);
    expect(chart.ancestors).toEqual([]);
    expect(chart.links.some((l) => l.item.expanded)).toBe(false);
    expect(buildRibbons(data, true, paths).ancestors[0]?.label).toBe("Gains");
    expect(
      drill(data.sources, ["income", "deleted"]).ancestors.map((n) => n.id),
    ).toEqual(["income"]);
  });

  it("keeps payments and refunds distinct and balances negative and zero changes", () => {
    const data = exampleFunds(false);
    const refund = { ...data.sources[2]!, inflows: 10, outflows: 25 };
    data.sources = [refund];
    const chart = buildRibbons(data, false, empty);
    expect(chart.links[0]?.from).not.toBe(chart.links[1]?.to);
    expect(byName(chart, "Decrease").amount).toBe(15);
    checkConservation(chart);
    refund.outflows = 10;
    expect(buildRibbons(data, false, empty).links).toHaveLength(2);
  });

  it("keeps both signs of an offsetting valuation group", () => {
    const data = exampleFunds(false);
    const group = data.sources.at(-1)!;
    group.children.push({
      ...group.children[0]!,
      id: "loss",
      valuation: -1700,
    });
    group.valuation = 0;
    const chart = buildRibbons(data, true, {
      inflows: ["valuation"],
      outflows: ["valuation"],
    });
    expect(byName(chart, "Gains").amount).toBe(1700);
    expect(byName(chart, "Losses").amount).toBe(1700);
    expect(chart.displayedChange).toBe(data.movement);
    checkConservation(chart);
  });

  it("retains fractional root contributions when each label rounds to zero", () => {
    const data = exampleFunds(false);
    data.sources = ["Salary", "Refund"].map((id) => ({
      ...data.sources[2]!,
      id,
      label: id,
      inflows: 0,
      outflows: 0,
      weights: { inflows: "0.005", outflows: "0" },
    }));
    const chart = buildRibbons(data, false, empty);
    expect(chart.displayedChange).toBe(0.01);
    expect(chart.rounded).toBe(true);
    expect(byName(chart, "Increase").amount).toBe(0.01);
    expect(chart.links.map((l) => l.size)).toEqual([0.005, 0.005, 0.01]);
    checkConservation(chart);
  });

  it("returns to the focused parent when the other side occupies the only extra column", () => {
    const data = exampleFunds(false);
    const graph = buildRibbons(data, true, focused, 820);
    const parent = back(focused, graph);
    expect(parent.focus).toEqual(["outflows", "housing"]);
    const resized = buildRibbons(data, true, parent, 1100);
    expect(
      navigateGroup(parent, resized, byName(resized, "Housing"), 1100),
    ).toEqual({
      ...both,
      outflows: [],
      focus: [],
    });
  });

  it("allocates visual widths to sub-cent children without altering reported cents", () => {
    const data = exampleFunds(false);
    const group = data.sources[0]!;
    group.inflows = 0.01;
    group.children = group.children.map((c) => ({
      ...c,
      inflows: 0,
      weights: { inflows: "0.005", outflows: "0" },
    }));
    const chart = buildRibbons(data, false, both);
    expect(chart.rounded).toBe(true);
    expect(byName(chart, "Salary").amount).toBe(0);
    expect(chart.links.find((l) => l.item.label === "Salary")?.size).toBe(
      0.005,
    );
    expect(byName(chart, "Income").amount).toBe(0.01);
    checkConservation(chart);
  });
});
