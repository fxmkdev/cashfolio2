import { englishReportT } from "@/shared/reporting/report-test-support";
import { describe, it, expect } from "vitest";
import { buildRibbons, drill, type FlowGraph } from "./chart-model";
import { exampleFunds, mixedValuations } from "./fixtures";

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
  it("balances the overview and preserves totals while focusing either side", () => {
    for (const cash of [true, false])
      for (const mode of ["exclude", "net", "gross"] as const) {
        const data = exampleFunds(cash);
        const chart = buildRibbons(data, mode, [], englishReportT);
        expect(chart.displayedChange).toBe(
          mode === "exclude" ? data.movement : data.change,
        );
        expect(chart.links.some((l) => l.item.valuation)).toBe(
          mode !== "exclude",
        );
        expect(
          chart.links.every((l) => l.from === "funds" || l.to === "funds"),
        ).toBe(true);
        checkConservation(chart);

        const housing = buildRibbons(
          data,
          mode,
          ["outflows", "housing"],
          englishReportT,
        );
        expect(housing.focus).toMatchObject({ label: "Housing", amount: 1900 });
        expect(housing.links.map((l) => l.item.label)).toEqual([
          "Rent",
          "Utilities",
          "Insurance",
        ]);
        expect(housing.links.every((l) => l.from === housing.focus?.id)).toBe(
          true,
        );
        expect(housing.displayedChange).toBe(chart.displayedChange);

        const income = buildRibbons(
          data,
          mode,
          ["inflows", "income"],
          englishReportT,
        );
        expect(income.links.map((l) => l.item.label)).toEqual([
          "Salary",
          "Interest",
        ]);
        expect(income.links.every((l) => l.to === income.focus?.id)).toBe(true);
        expect(income.displayedChange).toBe(chart.displayedChange);
      }
  });

  it("keeps ancestors in the breadcrumb but scales the chart to the selected group", () => {
    const graph = buildRibbons(
      exampleFunds(false),
      "gross",
      ["outflows", "housing", "utilities"],
      englishReportT,
    );
    expect(graph.ancestors.map((n) => n.label)).toEqual([
      "Housing",
      "Utilities",
    ]);
    expect(graph.focus?.amount).toBe(300);
    expect(Array.from(graph.items.values(), (item) => item.label)).toEqual([
      "Utilities",
      "Electricity",
      "Water",
      "Heating",
    ]);
    expect(graph.links.map((l) => l.size)).toEqual([140, 60, 100]);
    expect(graph.density).toBe(3);
  });

  it("falls back to the nearest visible group or the overview for stale paths", () => {
    const data = exampleFunds(false);
    const path = ["inflows", "valuation"];
    expect(
      buildRibbons(data, "exclude", path, englishReportT).focus,
    ).toBeUndefined();
    expect(buildRibbons(data, "gross", path, englishReportT).focus?.label).toBe(
      "Gains",
    );
    expect(
      buildRibbons(
        data,
        "net",
        ["inflows", "income", "deleted"],
        englishReportT,
      ).focus?.label,
    ).toBe("Income");
    expect(
      drill(data.sources.accountStructure, ["income", "deleted"]).ancestors.map(
        (n) => n.id,
      ),
    ).toEqual(["income"]);
  });

  it("keeps payments and refunds distinct and balances negative and zero changes", () => {
    const data = exampleFunds(false);
    const refund = {
      ...data.sources.accountStructure[2]!,
      inflows: 10,
      outflows: 25,
    };
    data.sources.accountStructure = [refund];
    const chart = buildRibbons(data, "exclude", [], englishReportT);
    expect(chart.links[0]?.from).not.toBe(chart.links[1]?.to);
    expect(byName(chart, "Decrease").amount).toBe(15);
    checkConservation(chart);
    refund.outflows = 10;
    expect(
      buildRibbons(data, "exclude", [], englishReportT).links,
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
    const chart = buildRibbons(data, "gross", [], englishReportT);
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
    const chart = buildRibbons(data, "exclude", [], englishReportT);
    expect(chart.displayedChange).toBe(0.01);
    expect(chart.rounded).toBe(true);
    expect(byName(chart, "Increase").amount).toBe(0.01);
    expect(chart.links.map((l) => l.size)).toEqual([0.005, 0.005, 0.01]);
    checkConservation(chart);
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
    const chart = buildRibbons(
      data,
      "exclude",
      ["inflows", "income"],
      englishReportT,
    );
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
    const gross = (side: string) =>
      buildRibbons(
        data,
        "gross",
        [side, "valuation"],
        englishReportT,
        "assetClass",
      );
    expect(byName(gross("inflows"), "Equities").amount).toBe(100);
    expect(byName(gross("outflows"), "Fixed Income").amount).toBe(100);
    const detail = (path: string[]) =>
      buildRibbons(data, "detail", path, englishReportT, "assetClass");
    expect(
      byName(detail(["inflows", "equities"]), "Investments / Stocks").node
        ?.target,
    ).toEqual({
      kind: "valuation",
      accountId: "stocks",
    });
    expect(
      byName(detail(["outflows", "fixed"]), "Investments / Bonds").direction,
    ).toBe("outflows");
    expect(detail([]).displayedChange).toBe(0);
    checkConservation(detail([]));
  });

  it.each([
    [1200, 900, "Net Gain", "inflows", "outflows"],
    [900, 1200, "Net Loss", "outflows", "inflows"],
  ] as const)(
    "nets %i gains and %i losses once and explains the result in reverse",
    (gain, loss, label, side, residualSide) => {
      const data = mixedValuations(gain, loss);
      const net = buildRibbons(data, "net", [], englishReportT);
      const gross = buildRibbons(data, "gross", [], englishReportT);
      const excluded = buildRibbons(data, "exclude", [], englishReportT);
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
      const detail = buildRibbons(data, "detail", [], englishReportT);
      const gains = buildRibbons(
        data,
        "detail",
        ["inflows", "investments"],
        englishReportT,
      );
      const losses = buildRibbons(
        data,
        "detail",
        ["outflows", "investments"],
        englishReportT,
      );
      expect(gains.links).toHaveLength(1);
      expect(losses.links).toHaveLength(1);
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
      expect(byName(gains, "Stocks")).toMatchObject({
        direction: "inflows",
        amount: gain,
      });
      expect(byName(losses, "Bonds")).toMatchObject({
        direction: "outflows",
        amount: loss,
      });
      for (const graph of [net, gross, excluded, detail])
        checkConservation(graph);
    },
  );

  it("offers detail only for actual offsets, even with no transaction flows", () => {
    const data = mixedValuations(100, 100, false);
    expect(buildRibbons(data, "net", [], englishReportT)).toMatchObject({
      offsetting: true,
      links: [],
    });
    const detail = buildRibbons(data, "detail", [], englishReportT);
    expect(detail.links).toHaveLength(2);
    expect(detail.items.has("balance")).toBe(false);
    checkConservation(detail);
    expect(buildRibbons(data, "exclude", [], englishReportT).offsetting).toBe(
      false,
    );
    data.sources.accountStructure = [];
    expect(buildRibbons(data, "net", [], englishReportT).offsetting).toBe(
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
    const net = buildRibbons(data, "net", [], englishReportT);
    expect(net.offsetting).toBe(false);
    expect(net.links.map((l) => l.size)).toEqual([0.001, 0.001]);
    for (const mode of ["net", "gross", "detail"] as const) {
      const chart = buildRibbons(data, mode, [], englishReportT);
      expect(chart.rounded).toBe(true);
      expect(chart.expectedChange).toBe(1);
      expect(chart.displayedChange).toBe(0);
      checkConservation(chart);
    }
  });
});
