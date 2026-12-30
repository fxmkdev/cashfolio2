import { englishReportT } from "@/shared/reporting/report-test-support";
import { buildRibbons } from "./chart-model";
import { describe, expect, it } from "vitest";
import { sourceNavigation } from "./flow-navigation";
import { deserialize } from "./use-flow-state";
import { mixedValuations } from "./fixtures";

describe("stored Sankey preferences", () => {
  it("defaults to Net, respects the previous opt-out and keeps Allocation independent", () => {
    expect(deserialize().valuationMode).toBe("net");
    expect(deserialize("invalid").valuationMode).toBe("net");
    expect(deserialize('{"valuations":true}').valuationMode).toBe("net");
    expect(deserialize('{"valuations":false}').valuationMode).toBe("exclude");
    expect(deserialize('{"valuationMode":"unknown"}').valuationMode).toBe(
      "net",
    );
    for (const valuationMode of ["net", "gross", "exclude"]) {
      const saved = { valuationMode, valuations: false };
      expect(deserialize(JSON.stringify(saved))).toMatchObject(saved);
    }
  });

  it("restores focus by scope and grouping and ignores old overview expansions", () => {
    const data = mixedValuations(1200, 900);
    let state = deserialize(
      JSON.stringify({
        paths: { "all:inflows": ["income"], "all:outflows": ["housing"] },
      }),
    );
    const view = (
      grouping: "accountStructure" | "assetClass" = "accountStructure",
    ) =>
      sourceNavigation(
        state,
        (patch) => {
          state = deserialize(JSON.stringify({ ...state, ...patch }));
        },
        data.sources[grouping],
        grouping,
      );
    expect(view().path).toEqual([]);
    const overview = buildRibbons(data, "net", [], englishReportT);
    const housing = overview.links.find(
      (l) => l.item.label === "Housing",
    )!.item;
    view().onFocus(housing);
    expect(view().path).toEqual(["outflows", "housing"]);
    expect(view("assetClass").path).toEqual([]);
    state.scope = "cash";
    expect(view().path).toEqual([]);
    state.scope = "all";
    view().onMode("gross");
    expect(view().path).toEqual(["outflows", "housing"]);
    view().onFocus();
    expect(view().path).toEqual([]);
    const gains = buildRibbons(data, "gross", [], englishReportT).links.find(
      (l) => l.item.label === "Gains",
    )!.item;
    view().onFocus(gains);
    expect(view().path).toEqual(["inflows", "valuation"]);
    view().onMode("exclude");
    expect(view().path).toEqual([]);
  });

  it("keeps net detail separate and resets it on exit or mode change", () => {
    const data = mixedValuations(1200, 900);
    let state = deserialize();
    const view = () =>
      sourceNavigation(
        state,
        (patch) => {
          state = { ...state, ...patch };
        },
        data.sources.accountStructure,
        "accountStructure",
      );
    const detail = buildRibbons(data, "detail", [], englishReportT);
    const losses = detail.links.find(
      (l) => l.item.direction === "outflows" && l.item.node,
    )!.item;
    view().onDetail(true);
    view().onFocus(losses);
    expect(view()).toMatchObject({
      inDetail: true,
      path: ["outflows", "investments"],
    });
    view().onDetail(false);
    expect(view()).toMatchObject({ inDetail: false, path: [] });
    view().onDetail(true);
    expect(view().path).toEqual([]);
    view().onFocus(losses);
    view().onMode("gross");
    expect(view()).toMatchObject({ inDetail: false, path: [] });
    view().onMode("net");
    view().onDetail(true);
    data.sources.accountStructure = [];
    expect(view().inDetail).toBe(false);
  });
});
