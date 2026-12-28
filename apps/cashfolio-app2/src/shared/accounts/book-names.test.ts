import { it, expect } from "vitest";
import { createAppI18n } from "@/i18n";
import { bookNames, type BookNamesData } from "./book-names";
import { reportLabels } from "../reporting/report-labels";
import { validateClassificationChange } from "../classification/classification-rules";
import { resolveClassChange } from "../classification/class-change";
import { defaultAssetClassNodes } from "../classification/asset-class";

const data: BookNamesData = {
  languages: ["de", "es"],
  groups: [
    {
      id: "g",
      name: "Wohnen",
      parentGroupId: null,
      nameTranslations: { es: "Vivienda" },
    },
    { id: "sub", name: "Berlin", parentGroupId: "g" },
  ],
  accounts: [
    {
      id: "r",
      groupId: "sub",
      name: "Miete",
      nameTranslations: { es: "Alquiler" },
    },
  ],
};
const custom = {
  id: "custom",
  name: "Anlagen",
  nameTranslations: { es: "Inversiones" },
  parentId: null,
  sortOrder: 0,
  usesDefaultName: false,
};
it("uses different names for the same paths, report rows and historical links without changing the source", () => {
  const es = bookNames(data, "es");
  const de = bookNames(data, "de");
  const account = {
    id: "r",
    name: "Miete",
    groupPathSegments: ["Wohnen", "Berlin"],
  };
  expect(es.accountWithPath(account)).toEqual({
    id: "r",
    name: "Alquiler",
    groupPathSegments: ["Vivienda", "Berlin"],
  });
  expect(de.accountWithPath(account)).toEqual(account);
  expect(es.aliases(es.accountPath("r"))).toEqual([
    "Wohnen",
    "Vivienda",
    "Berlin",
  ]);
  expect(de.accountLabel(account)).toBe(account);
  expect(es.group("missing", "Other")).toBe("Other");
  const labels = reportLabels([custom], createAppI18n("es").t, es);
  expect(labels.classPath("custom")).toBe("Inversiones");
  expect(labels.searchAliases("asset-class:custom")).toEqual([
    "Anlagen",
    "Inversiones",
  ]);
  expect(labels.searchAliases("account:r")).toEqual(["Miete", "Alquiler"]);
  expect(labels.searchAliases("group:g")).toEqual(["Wohnen", "Vivienda"]);
  expect(labels.searchAliases("total")).toEqual([]);
  expect(
    labels.tree([
      {
        id: "account:r",
        label: "Miete",
        amount: 50,
        accountGroupPath: ["Wohnen", "Berlin"],
        children: [],
      },
    ]),
  ).toEqual([
    {
      id: "account:r",
      label: "Alquiler",
      amount: 50,
      accountGroupPath: ["Vivienda", "Berlin"],
      children: [],
    },
  ]);
  expect(
    labels.history([
      { value: "group:g", kind: "group", label: "Wohnen", treeLabel: "Wohnen" },
      {
        value: "account:r",
        kind: "account",
        label: "Wohnen / Miete",
        treeLabel: "Miete",
        parentValue: "group:g",
      },
    ])[1],
  ).toMatchObject({
    value: "account:r",
    label: "Vivienda / Alquiler",
    treeLabel: "Alquiler",
  });
});
it("preserves translations on move, checks translated conflicts and clears custom names on restore", () => {
  const renamed = { ...custom, id: "EQUITIES" };
  expect(
    resolveClassChange(renamed, {
      id: renamed.id,
      nameAction: "keep",
      parentId: "other",
    }).nameTranslations,
  ).toEqual(custom.nameTranslations);
  const restored = resolveClassChange(renamed, {
    id: renamed.id,
    nameAction: "restore",
  });
  expect(restored).toMatchObject({
    name: "Equities",
    usesDefaultName: true,
    nameTranslations: {},
  });
  const original = defaultAssetClassNodes.find((n) => n.id === "EQUITIES")!;
  expect(() =>
    validateClassificationChange(
      [original],
      { ...custom, id: undefined, nameTranslations: { de: "Aktien" } },
      ["en", "de"],
    ),
  ).toThrow(expect.objectContaining({ language: "de" }));
});
