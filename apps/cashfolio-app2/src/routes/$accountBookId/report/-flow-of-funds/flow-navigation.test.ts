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

  it("restores the correct scope, focused path and overview expansions across reloads", () => {
    const data = mixedValuations(1200, 900);
    let state = deserialize();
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
    const overview = { inflows: ["income"], outflows: ["housing"], focus: [] };
    view().onPaths(overview);
    view().onDetail(true);
    const drill = {
      inflows: [],
      outflows: [],
      focus: ["outflows", "investments"],
    };
    view().onPaths(drill);
    expect(view()).toMatchObject({ inDetail: true, paths: drill });
    expect(view("assetClass")).toMatchObject({
      inDetail: false,
      paths: { inflows: [], outflows: [], focus: [] },
    });
    view("assetClass").onDetail(true);
    const assetDrill = { ...drill, focus: ["inflows", "equities"] };
    view("assetClass").onPaths(assetDrill);
    expect(view()).toMatchObject({ inDetail: true, paths: drill });
    state.scope = "cash";
    expect(view()).toMatchObject({
      inDetail: false,
      paths: { inflows: [], outflows: [], focus: [] },
    });
    state.scope = "all";
    expect(view("assetClass")).toMatchObject({
      inDetail: true,
      paths: assetDrill,
    });
    expect(view()).toMatchObject({ inDetail: true, paths: drill });
    view().onDetail(false);
    expect(view()).toMatchObject({ inDetail: false, paths: overview });
    view().onDetail(true);
    expect(view().paths.focus).toEqual([]);
    view().onMode("gross");
    expect(view()).toMatchObject({ inDetail: false, paths: overview });
    view().onPaths({
      ...overview,
      inflows: ["valuation"],
      focus: ["inflows", "valuation"],
    });
    view().onMode("exclude");
    expect(view().paths).toEqual({ ...overview, inflows: [] });
    view().onMode("net");
    view().onDetail(true);
    data.sources.accountStructure = [];
    expect(view().inDetail).toBe(false);
  });
});
