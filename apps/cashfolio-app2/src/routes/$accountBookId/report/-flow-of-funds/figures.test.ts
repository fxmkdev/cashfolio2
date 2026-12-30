import { expect, test } from "vitest";
import { englishReportT } from "@/shared/reporting/report-test-support";
import { buildPeriodDisplay } from "@/shared/reporting/period-display";
import { annualFixture } from "../-history/annual-history.test-support";
import { buildRibbons } from "./chart-model";
import { mixedValuations } from "./fixtures";
import { ribbonFigure } from "./figures";

const model = buildPeriodDisplay({
  ...annualFixture().overview,
  flowValuation: {
    gainsLosses: {
      total: "partial",
    },
    totalReturn: { total: "partial" },
  },
});
const summary = mixedValuations(20, 80, false);
const root = summary.sources.accountStructure[0];
root.valuationIssue = "partial";
root.children[0].valuationIssue = "partial";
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
        summary,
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
test("keeps cash valuation and change independent of book-wide gains and unavailable external flow", () => {
  const cash = mixedValuations(10, 0, false);
  cash.valuationIssue = "partial";
  cash.changeIssue = "partial";
  const display = buildPeriodDisplay({
    ...annualFixture().overview,
    flowValuation: {
      cashFlow: { total: "unavailable" },
      gainsLosses: { total: "unavailable" },
    },
  });
  expect(display.fundMovements("cash", cash)).toMatchObject({
    movement: { value: null },
    valuation: { value: 2, issue: "partial" },
    change: { value: 2, issue: "partial" },
  });
  for (const mode of ["net", "gross"] as const) {
    const graph = buildRibbons(cash, mode, paths, englishReportT);
    const balance = graph.items.get("balance")!;
    expect(ribbonFigure(display, "cash", mode, balance, cash)).toMatchObject({
      value: 2,
      total: 10,
      issue: "partial",
    });
    expect(
      ribbonFigure(display, "cash", "exclude", balance, cash).value,
    ).toBeNull();
  }
  expect(
    display.fundMovements("cash", mixedValuations(10, 0, false)).valuation,
  ).toMatchObject({ value: 2, issue: undefined });
});
