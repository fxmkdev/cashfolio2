import { describe, expect, it } from "vitest";
import { defaultAssetClassNodes } from "./asset-class";
import {
  assetClassSource,
  missingAssetClasses,
  planDefaultAdditions,
} from "./asset-class-defaults";

const equities = defaultAssetClassNodes.find((node) => node.id === "EQUITIES")!;
const custom = { ...equities, id: "custom", usesDefaultName: false };

describe("asset class source", () => {
  it("uses the built-in ID, name choice and immediate parent independently of order", () => {
    expect(assetClassSource(custom).source).toBe("custom");
    expect(assetClassSource({ ...equities, parentId: undefined }).source).toBe(
      "default",
    );
    const reordered = { ...equities, sortOrder: 42 };
    expect(assetClassSource(reordered).source).toBe("default");
    expect(
      assetClassSource({ ...equities, usesDefaultName: false }),
    ).toMatchObject({
      source: "customized",
      renamed: true,
      moved: false,
    });
    expect(assetClassSource({ ...equities, parentId: "custom" })).toMatchObject(
      {
        source: "customized",
        renamed: false,
        moved: true,
      },
    );
  });
});

describe("reviewing default asset classes", () => {
  it("upgrades an eight-root book once without reordering Other Assets", () => {
    const legacy = defaultAssetClassNodes
      .filter((node) => !node.parentId && node.id !== "MULTI_ASSET_INVESTMENTS")
      .map((node, sortOrder) => ({ ...node, sortOrder }));
    const missing = missingAssetClasses(legacy, ["en"]);
    expect(missing).toHaveLength(16);
    const additions = planDefaultAdditions(
      legacy,
      ["en"],
      missing.map(({ node }) => node.id).reverse(),
    );
    expect(additions[0]).toMatchObject({
      id: "MULTI_ASSET_INVESTMENTS",
      sortOrder: 8,
    });
    expect(legacy[7]).toMatchObject({ id: "OTHER_ASSETS", sortOrder: 7 });
    expect(additions.slice(1)).toEqual(
      defaultAssetClassNodes.filter((node) => node.parentId),
    );
    expect(missingAssetClasses([...legacy, ...additions], ["en"])).toEqual([]);
  });

  it("uses the current parent by ID and leaves moved children alone", () => {
    const parent = {
      ...equities,
      parentId: custom.id,
      name: "Shares",
      usesDefaultName: false,
    };
    const moved = { ...custom, id: "PRIVATE_EQUITY", name: "Private" };
    const sibling = {
      ...custom,
      id: "my-shares",
      name: "My Shares",
      parentId: parent.id,
      sortOrder: 7,
    };
    const nodes = [custom, parent, moved, sibling];
    const ids = missingAssetClasses(nodes, ["en"]).map(({ node }) => node.id);
    expect(ids).not.toContain(parent.id);
    expect(ids).not.toContain(moved.id);
    expect(planDefaultAdditions(nodes, ["en"], ["LISTED_EQUITIES"])).toEqual([
      {
        id: "LISTED_EQUITIES",
        name: "Listed Equities",
        usesDefaultName: true,
        parentId: parent.id,
        sortOrder: 8,
      },
    ]);
  });

  it("blocks translated duplicates and their children but allows unrelated additions", () => {
    const nodes = [{ ...custom, name: "aKTIEN" }];
    const missing = missingAssetClasses(nodes, ["en", "de"]);
    expect(
      missing.find(({ node }) => node.id === equities.id)?.conflict,
    ).toMatchObject({ name: "Aktien", language: "de" });
    expect(
      missing
        .filter((item) => item.blockedByParent)
        .map((item) => item.node.id),
    ).toEqual(["LISTED_EQUITIES", "PRIVATE_EQUITY"]);
    expect(
      planDefaultAdditions(nodes, ["en", "de"], ["REAL_ESTATE"]),
    ).toHaveLength(1);
    expect(() =>
      planDefaultAdditions(nodes, ["en", "de"], ["EQUITIES"]),
    ).toThrow(expect.objectContaining({ code: "assetClassNameConflict" }));
    expect(planDefaultAdditions(nodes, ["en"], ["EQUITIES"])).toHaveLength(1);
    expect(
      missingAssetClasses([custom], ["de"]).find(
        ({ node }) => node.id === equities.id,
      )?.conflict,
    ).toMatchObject({ name: "Equities", language: "en" });
  });

  it.each(
    [
      [],
      ["EQUITIES"],
      ["unknown"],
      ["PRIVATE_EQUITY", "PRIVATE_EQUITY"],
      ["BANK_DEPOSITS"],
    ].map((ids) => ({ ids })),
  )("rejects invalid or incomplete selections $ids", ({ ids }) => {
    expect(() => planDefaultAdditions([equities], ["en"], ids)).toThrow();
  });
});
