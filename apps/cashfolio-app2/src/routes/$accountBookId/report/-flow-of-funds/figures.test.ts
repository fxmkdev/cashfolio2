import { expect, test } from "vitest";
import { englishReportT } from "@/shared/reporting/report-test-support";
import { buildPeriodDisplay } from "@/shared/reporting/period-display";
import { annualFixture } from "../-history/annual-history.test-support";
import { buildRibbons } from "./chart-model";
import { mixedValuations } from "./fixtures";
import { fundFigures, ribbonFigure } from "./figures";

const model = buildPeriodDisplay({
  ...annualFixture().overview,
  flowValuation: {
    gainsLosses: {
      total: "partial",
      investments: "partial",
      "gain-loss-investment:class:unit": "unavailable",
    },
    totalReturn: { total: "partial" },
  },
});
const summary = mixedValuations(20, 80, false);
const paths = { inflows: [], outflows: [] };
test("keeps signed results and valuation warnings across net, gross and reversed detail links", () => {
  for (const mode of ["net", "gross", "detail"] as const) {
    const graph = buildRibbons(summary, mode, paths, englishReportT);
    const project = (id: string) =>
      ribbonFigure(
        model,
        "all",
        mode === "gross" ? "gross" : "net",
        graph.items.get(id)!,
      );
    expect(project("balance")).toMatchObject({
      total: -60,
      value: -12,
      issue: "partial",
    });
    if (mode === "net")
      expect(project("net-valuation")).toMatchObject({
        total: -60,
        value: -12,
        issue: "partial",
      });
    else {
      const loss = graph.links.find((link) => link.item.amount === 80)!;
      expect(loss.size).toBe(80);
      expect(project(loss.item.id)).toMatchObject({
        total: -80,
        value: -16,
        issue: "partial",
      });
    }
  }
});
test("keeps source, allocation, group and cash valuations separate even with shared IDs", () => {
  const row = summary.allocation.accountStructure[1];
  expect(fundFigures(model, "all", row, "allocation").change).toMatchObject({
    value: -12,
    issue: "partial",
  });
  expect(
    fundFigures(
      model,
      "all",
      { ...row, id: "gl:allocation-investment:class:unit" },
      "valuation",
    ).change.value,
  ).toBeNull();
  expect(
    fundFigures(
      model,
      "all",
      { ...row, sourceIssues: { movement: "unavailable" } },
      "source",
    ).change.value,
  ).toBeNull();
  expect(fundFigures(model, "cash", row, "allocation").valuation).toMatchObject(
    { value: -12, issue: undefined },
  );
  expect(fundFigures(model, "all", summary, "source").valuation).toMatchObject({
    value: -12,
    issue: "partial",
  });
});
