import { describe, it, expect } from "vitest";
import { createAppI18n } from "@/i18n";
import {
  classificationOptions,
  defaultAssetClassNodes,
  defaultAssetClassIds,
  type ClassificationNode,
} from "./asset-class";
import {
  assetClassDisplayNames,
  translatedDefaults,
  defaultsForLanguage,
} from "./asset-class-names";
import { validateClassificationChange } from "./classification-rules";
import { resolveClassChange } from "./class-change";

const equities = defaultAssetClassNodes.find((n) => n.id === "EQUITIES")!;
const custom: ClassificationNode = {
  ...equities,
  id: "custom",
  name: "Aktien",
  usesDefaultName: false,
  sortOrder: 0,
};
const german = defaultsForLanguage("de");
describe("translated asset classes", () => {
  it("has a nonempty entry for every stable ID in every catalog, before fallback", () => {
    const app = createAppI18n("en");
    const ids = Object.keys(defaultAssetClassIds).sort();
    expect(ids).toHaveLength(24);
    for (const language of Object.keys(app.store.data)) {
      const entries = app.getResourceBundle(language, "assetClasses").defaults;
      expect(Object.keys(entries).sort()).toEqual(ids);
      for (const [id, name] of translatedDefaults(
        app.getFixedT(language, "assetClasses"),
      )) {
        expect(entries[id].trim()).not.toBe("");
        expect(name).toBe(entries[id]);
      }
    }
    for (const node of defaultAssetClassNodes)
      expect(defaultsForLanguage("en").get(node.id)).toBe(node.name);
  });
  it("preserves existing Spanish custom names but prevents new collisions", () => {
    const sibling = { ...custom, name: "Renta variable" };
    const labels = assetClassDisplayNames(
      [equities, sibling],
      defaultsForLanguage("es"),
    );
    expect(labels.get(sibling.id)).toBe(sibling.name);
    expect(labels.get(equities.id)).toBe("Renta variable (Equities)");
    const change = { name: "RENTA VARIABLE", parentId: null };
    expect(() =>
      validateClassificationChange([equities], change, ["en", "de"]),
    ).not.toThrow();
    expect(() =>
      validateClassificationChange([equities], change, ["en", "de", "es"]),
    ).toThrow(
      expect.objectContaining({
        code: "assetClassNameConflict",
        language: "es",
      }),
    );
  });

  it("falls back without changing another viewer's catalog", () => {
    const app = createAppI18n("de");
    app.addResource("de", "assetClasses", "defaults.EQUITIES", "");
    expect(
      translatedDefaults(app.getFixedT(null, "assetClasses")).get("EQUITIES"),
    ).toBe("Equities");
    expect(german.get("EQUITIES")).toBe("Aktien");
  });
  it("translates only default path segments and preserves ordering and stored names", () => {
    const nodes = [
      equities,
      { ...custom, parentId: equities.id, name: "My Shares" },
    ];
    const paths = () =>
      classificationOptions(nodes, assetClassDisplayNames(nodes, german)).map(
        (n) => n.label,
      );
    expect(paths()).toEqual(["Aktien", "Aktien / My Shares"]);
    expect(classificationOptions(nodes)[1].label).toBe("Equities / My Shares");
    nodes[0] = {
      ...equities,
      ...resolveClassChange(equities, {
        id: equities.id,
        nameAction: "rename",
        name: "Equities",
        parentId: null,
      }),
    };
    expect(paths()[1]).toBe("Equities / My Shares");
    nodes[0] = {
      ...nodes[0],
      ...resolveClassChange(nodes[0], {
        id: equities.id,
        nameAction: "restore",
      }),
    };
    expect(paths()[1]).toBe("Aktien / My Shares");
  });
  it("qualifies only the default, even when a sibling has the first qualifier", () => {
    const taken = { ...custom, id: "taken", name: "AKTIEN (Equities)" };
    const nodes = [equities, custom, taken];
    const labels = assetClassDisplayNames(nodes, german);
    expect(labels.get(custom.id)).toBe("Aktien");
    expect(labels.get(taken.id)).toBe(taken.name);
    expect(labels.get(equities.id)).toBe("Aktien (Equities) 2");
    expect(
      assetClassDisplayNames(nodes, defaultsForLanguage("en")).get(equities.id),
    ).toBe("Equities");
    expect(
      assetClassDisplayNames([custom, equities], german).get(equities.id),
    ).toBe("Aktien (Equities)");
    expect(() =>
      validateClassificationChange(nodes, { name: "Other", parentId: null }, [
        "en",
        "de",
      ]),
    ).not.toThrow();
  });
  it("checks a moved default in the new branch even if its text did not change", () => {
    const parent = { ...custom, id: "parent", name: "Other" };
    const nodes = [equities, parent, { ...custom, parentId: parent.id }];
    const change = {
      id: equities.id,
      ...resolveClassChange(equities, {
        id: equities.id,
        nameAction: "keep",
        parentId: parent.id,
      }),
    };
    expect(() =>
      validateClassificationChange(nodes, change, ["en", "de"]),
    ).toThrow(
      expect.objectContaining({
        code: "assetClassNameConflict",
        language: "de",
      }),
    );
    expect(() =>
      validateClassificationChange(nodes, change, ["en"]),
    ).not.toThrow();
  });
  it("checks unqualified names on create and rename only among siblings in enabled languages", () => {
    const other = { ...custom, name: "Other" };
    const nodes = [equities, other];
    for (const id of [undefined, other.id]) {
      const change = { id, parentId: null, name: "  aKtIen " };
      expect(() =>
        validateClassificationChange(nodes, change, ["en", "de"]),
      ).toThrow(
        expect.objectContaining({
          code: "assetClassNameConflict",
          language: "de",
          name: "Aktien",
          defaultId: "EQUITIES",
        }),
      );
      expect(() =>
        validateClassificationChange(nodes, change, ["en"]),
      ).not.toThrow();
      expect(() =>
        validateClassificationChange(
          nodes,
          { ...change, parentId: equities.id },
          ["en", "de"],
        ),
      ).not.toThrow();
    }
  });
});
