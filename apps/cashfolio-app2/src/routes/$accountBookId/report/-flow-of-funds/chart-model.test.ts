import { englishReportT } from "@/shared/reporting/report-test-support";
import { describe, it, expect } from "vitest";
import {
  buildRibbons,
  drill,
  type FlowGraph,
  type FlowPaths,
} from "./chart-model";
import { back, navigateGroup } from "./flow-navigation";
import { exampleFunds, mixedValuations } from "./fixtures";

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
      for (const mode of ["exclude", "net", "gross"] as const) {
        const include = mode !== "exclude";
        const data = exampleFunds(cash);
        const overview = buildRibbons(data, mode, empty, englishReportT);
        const chart = buildRibbons(data, mode, both, englishReportT);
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
    const overview = buildRibbons(data, "gross", both, englishReportT);
    const paths = navigateGroup(
      both,
      overview,
      byName(overview, "Utilities"),
      1200,
    );
    expect(paths).toEqual(focused);
    const wide = buildRibbons(data, "gross", paths, englishReportT);
    expect(byName(wide, "Housing")).toBeDefined();
    expect(byName(wide, "Rent")).toBeDefined();
    expect(byName(wide, "Income")).toBeUndefined();
    expect(byName(wide, "Increase")).toBeUndefined();
    checkConservation(wide);
    expect(back(paths, wide)).toEqual({ ...both, focus: [] });
    const narrow = buildRibbons(data, "gross", paths, englishReportT, 340);
    expect(byName(narrow, "Housing")).toBeUndefined();
    expect(byName(narrow, "Electricity")).toBeDefined();
    expect(back(paths, narrow).focus).toEqual(["outflows", "housing"]);
  });

  it("opens focus when a new column cannot fit and collapses one side independently", () => {
    const data = exampleFunds(false);
    const chart = buildRibbons(data, "gross", both, englishReportT);
    expect(navigateGroup(both, chart, byName(chart, "Income"), 1100)).toEqual({
      ...both,
      inflows: [],
      focus: [],
    });
    const single: FlowPaths = { ...empty, outflows: ["housing"] };
    const medium = buildRibbons(data, "gross", single, englishReportT, 820);
    const focus = navigateGroup(single, medium, byName(medium, "Income"), 820);
    expect(focus).toEqual({ ...single, focus: ["inflows", "income"] });
    const small = buildRibbons(data, "gross", empty, englishReportT, 400);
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
    const chart = buildRibbons(data, "exclude", paths, englishReportT);
    expect(chart.ancestors).toEqual([]);
    expect(chart.links.some((l) => l.item.expanded)).toBe(false);
    expect(
      buildRibbons(data, "gross", paths, englishReportT).ancestors[0]?.label,
    ).toBe("Gains");
    expect(
      drill(data.sources.accountStructure, ["income", "deleted"]).ancestors.map(
        (n) => n.id,
      ),
    ).toEqual(["income"]);
  });

  it("nets each account before rolling up either side of a shared group", () => {
    const data = exampleFunds(true);
    const leaf = data.sources.accountStructure[2]!;
    const account = (
      id: string,
      inflows: number,
      outflows: number,
      netWeight: string,
    ) => ({
      ...leaf,
      id,
      label: id,
      inflows,
      outflows,
      netWeight,
      target: { kind: "source" as const, accountId: id },
    });
    const reserves = {
      ...data.sources.accountStructure[0]!,
      id: "reserves",
      label: "Reserves",
      inflows: 4000,
      outflows: 5400,
      children: [
        account("A", 3000, 2000, "1000"),
        account("B", 500, 2900, "-2400"),
        account("C", 500, 500, "0"),
      ],
    };
    const paths = { inflows: ["reserves"], outflows: ["reserves"] };
    data.sources.accountStructure = [reserves];
    const graph = buildRibbons(data, "exclude", paths, englishReportT);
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
    checkConservation(graph);
    data.sources.accountStructure = [account("D", 1, 1, "-0.001")];
    const small = buildRibbons(data, "exclude", empty, englishReportT);
    expect(small.links.find((l) => l.item.label === "D")).toMatchObject({
      size: 0.001,
      item: { amount: 0, direction: "outflows" },
    });
    data.sources.accountStructure = [account("C", 500, 500, "0")];
    expect(buildRibbons(data, "exclude", empty, englishReportT)).toMatchObject({
      links: [],
      netted: true,
      displayedChange: 0,
    });
  });

  it("keeps payments and refunds distinct and balances negative and zero changes", () => {
    const data = exampleFunds(false);
    const refund = {
      ...data.sources.accountStructure[2]!,
      inflows: 10,
      outflows: 25,
    };
    data.sources.accountStructure = [refund];
    const chart = buildRibbons(data, "exclude", empty, englishReportT);
    expect(chart.links[0]?.from).not.toBe(chart.links[1]?.to);
    expect(byName(chart, "Decrease").amount).toBe(15);
    checkConservation(chart);
    refund.outflows = 10;
    expect(
      buildRibbons(data, "exclude", empty, englishReportT).links,
    ).toHaveLength(2);
  });

  it("keeps both signs of an offsetting valuation group", () => {
    const data = exampleFunds(false);
    const group = data.sources.accountStructure.at(-1)!;
    group.children.push({
      ...group.children[0]!,
      id: "loss",
      valuation: -1700,
    });
    group.valuation = 0;
    const chart = buildRibbons(
      data,
      "gross",
      {
        inflows: ["valuation"],
        outflows: ["valuation"],
      },
      englishReportT,
    );
    expect(byName(chart, "Gains").amount).toBe(1700);
    expect(byName(chart, "Losses").amount).toBe(1700);
    expect(chart.displayedChange).toBe(data.movement);
    checkConservation(chart);
  });

  it("retains fractional root contributions when each label rounds to zero", () => {
    const data = exampleFunds(false);
    data.sources.accountStructure = ["Salary", "Refund"].map((id) => ({
      ...data.sources.accountStructure[2]!,
      id,
      label: id,
      inflows: 0,
      outflows: 0,
      weights: { inflows: "0.005", outflows: "0" },
    }));
    const chart = buildRibbons(data, "exclude", empty, englishReportT);
    expect(chart.displayedChange).toBe(0.01);
    expect(chart.rounded).toBe(true);
    expect(byName(chart, "Increase").amount).toBe(0.01);
    expect(chart.links.map((l) => l.size)).toEqual([0.005, 0.005, 0.01]);
    checkConservation(chart);
  });

  it("returns to the focused parent when the other side occupies the only extra column", () => {
    const data = exampleFunds(false);
    const graph = buildRibbons(data, "gross", focused, englishReportT, 820);
    const parent = back(focused, graph);
    expect(parent.focus).toEqual(["outflows", "housing"]);
    const resized = buildRibbons(data, "gross", parent, englishReportT, 1100);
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
    const group = data.sources.accountStructure[0]!;
    group.inflows = 0.01;
    group.children = group.children.map((c) => ({
      ...c,
      inflows: 0,
      weights: { inflows: "0.005", outflows: "0" },
    }));
    const chart = buildRibbons(data, "exclude", both, englishReportT);
    expect(chart.rounded).toBe(true);
    expect(byName(chart, "Salary").amount).toBe(0);
    expect(chart.links.find((l) => l.item.label === "Salary")?.size).toBe(
      0.005,
    );
    expect(byName(chart, "Income").amount).toBe(0.01);
    checkConservation(chart);
  });
});

describe("Gains/Losses display", () => {
  it("shows classes in Gross and keeps both sides of an offset in Net detail", () => {
    const data = mixedValuations(100, 100);
    const gross = buildRibbons(
      data,
      "gross",
      {
        inflows: ["valuation"],
        outflows: ["valuation"],
      },
      englishReportT,
      1200,
      "assetClass",
    );
    expect(byName(gross, "Equities").amount).toBe(100);
    expect(byName(gross, "Fixed Income").amount).toBe(100);
    expect(gross.displayedChange).toBe(data.change);
    const detail = buildRibbons(
      data,
      "detail",
      {
        inflows: ["equities"],
        outflows: ["fixed"],
      },
      englishReportT,
      1200,
      "assetClass",
    );
    expect(byName(detail, "Investments / Stocks").node?.target).toEqual({
      kind: "valuation",
      accountId: "stocks",
    });
    expect(byName(detail, "Investments / Bonds").direction).toBe("outflows");
    expect(detail.displayedChange).toBe(0);
    checkConservation(gross);
    checkConservation(detail);
  });

  it.each([
    [1200, 900, "Net Gain", "inflows", "outflows"],
    [900, 1200, "Net Loss", "outflows", "inflows"],
  ] as const)(
    "nets %i gains and %i losses once and explains the result in reverse",
    (gain, loss, label, side, residualSide) => {
      const data = mixedValuations(gain, loss);
      const net = buildRibbons(data, "net", both, englishReportT);
      const gross = buildRibbons(data, "gross", empty, englishReportT);
      const excluded = buildRibbons(data, "exclude", empty, englishReportT);
      expect(net.links.filter((l) => l.item.valuation)).toHaveLength(1);
      expect(byName(net, label)).toMatchObject({
        direction: side,
        opensValuation: true,
        amount: 300,
      });
      expect(byName(gross, "Gains").amount).toBe(gain);
      expect(byName(gross, "Losses").amount).toBe(loss);
      expect(excluded.links.some((l) => l.item.valuation)).toBe(false);
      expect(excluded.displayedChange).toBe(data.movement);
      for (const chart of [net, gross]) {
        expect(chart.displayedChange).toBe(data.change);
        expect(chart.expectedChange).toBe(data.change);
      }
      const initial = buildRibbons(data, "detail", empty, englishReportT);
      const paths = navigateGroup(
        empty,
        initial,
        byName(initial, "Investments"),
        1200,
      );
      const expanded = buildRibbons(data, "detail", paths, englishReportT);
      const losses = expanded.links.find(
        (l) => l.item.direction === "outflows" && l.item.node,
      )!.item;
      const detail = buildRibbons(
        data,
        "detail",
        navigateGroup(paths, expanded, losses, 1200),
        englishReportT,
      );
      const narrow = buildRibbons(
        data,
        "detail",
        navigateGroup(empty, initial, losses, 390),
        englishReportT,
        390,
      );
      expect(narrow.ancestors.map((n) => n.label)).toEqual(["Investments"]);
      expect(byName(narrow, "Bonds").amount).toBe(loss);
      expect(detail.links.every((l) => l.item.valuation)).toBe(true);
      expect(detail.gains).toBe(gain);
      expect(detail.losses).toBe(loss);
      expect(detail.expectedChange).toBe(gain - loss);
      expect(detail.displayedChange).toBe(gain - loss);
      expect(byName(detail, label)).toMatchObject({
        direction: residualSide,
        opensValuation: false,
        amount: 300,
      });
      expect(byName(detail, "Stocks")).toMatchObject({
        direction: "inflows",
        amount: gain,
      });
      expect(byName(detail, "Bonds")).toMatchObject({
        direction: "outflows",
        amount: loss,
      });
      for (const graph of [net, gross, excluded, detail])
        checkConservation(graph);
    },
  );

  it("offers detail only for actual offsets, even with no transaction flows", () => {
    const data = mixedValuations(100, 100, false);
    expect(buildRibbons(data, "net", empty, englishReportT)).toMatchObject({
      offsetting: true,
      links: [],
    });
    const detail = buildRibbons(data, "detail", empty, englishReportT);
    expect(detail.links).toHaveLength(2);
    expect(detail.items.has("balance")).toBe(false);
    checkConservation(detail);
    expect(
      buildRibbons(data, "exclude", empty, englishReportT).offsetting,
    ).toBe(false);
    data.sources.accountStructure = [];
    expect(buildRibbons(data, "net", empty, englishReportT).offsetting).toBe(
      false,
    );
  });

  it("uses exact weights and discloses differences from incomplete reported amounts", () => {
    const data = mixedValuations(0, 0, false);
    const group = data.sources.accountStructure[0]!.children[0]!;
    group.children[0]!.weights = { inflows: "0.005", outflows: "0" };
    group.children[1]!.weights = { inflows: "0", outflows: "0.004" };
    data.partial = true;
    data.valuation = 1;
    data.change = 1;
    const net = buildRibbons(data, "net", empty, englishReportT);
    expect(net.offsetting).toBe(false);
    expect(net.links.map((l) => l.size)).toEqual([0.001, 0.001]);
    for (const mode of ["net", "gross", "detail"] as const) {
      const chart = buildRibbons(data, mode, empty, englishReportT);
      expect(chart.rounded).toBe(true);
      expect(chart.expectedChange).toBe(1);
      expect(chart.displayedChange).toBe(0);
      checkConservation(chart);
    }
  });
});
