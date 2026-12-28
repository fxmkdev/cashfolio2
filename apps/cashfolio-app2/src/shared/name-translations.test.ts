import { describe, it, expect } from "vitest";
import {
  readNameTranslations,
  displayName,
  namesConflict,
  nameConflictField,
  nameAliases,
} from "./name-translations";
import {
  validateAccountName,
  validateAccountGroupName,
} from "./accounts/account-validation";
import { planAccountMove } from "./accounts/organize/move";
import type { OrganizeNode } from "./accounts/organize/types";

describe("shared name translations", () => {
  const rent = {
    name: "Miete",
    nameTranslations: { es: "Alquiler", en: "Rent" },
  };
  it("keeps the fallback independent of the enabled language and ignores cleared fields", () => {
    expect(readNameTranslations({ es: "  Alquiler ", de: " " })).toEqual({
      es: "Alquiler",
    });
    expect(readNameTranslations(undefined)).toEqual({});
    expect(displayName(rent, "es")).toBe("Alquiler");
    expect(displayName(rent, "de")).toBe("Miete");
    expect(displayName(rent, "en-US")).toBe("Miete");
    expect(nameAliases(rent)).toEqual(["Miete", "Alquiler", "Rent"]);
  });
  it.each([
    null,
    [],
    false,
    { en: 42 },
    { fr: "Autre" },
    { de: "x".repeat(256) },
  ])("rejects invalid translations %j", (value) => {
    expect(() => readNameTranslations(value)).toThrow();
  });
  it("points to the editable name that caused the conflict", () => {
    expect(nameConflictField(rent, "alquiler")).toBe("es");
    expect(nameConflictField(rent, "Miete")).toBe("name");
    expect(
      nameConflictField({ name: "Rent", nameTranslations: { en: "  " } }, rent),
    ).toBe("name");
    expect(nameConflictField(rent, "Housing")).toBeUndefined();
  });
  it("checks both the stored name and each effective sibling name", () => {
    expect(
      namesConflict(rent, { name: "Rent", nameTranslations: { en: "Rental" } }),
    ).toBe(false);
    expect(
      namesConflict(rent, {
        name: "miete",
        nameTranslations: { de: "Wohnung" },
      }),
    ).toBe(true);
    expect(validateAccountName("Lease", [rent], { es: "alquiler" })).toMatch(
      /already exists/,
    );
    expect(validateAccountGroupName("Rent", [rent], { en: "" })).toMatch(
      /already exists/,
    );
    expect(validateAccountName("Lease", [rent], { de: "Rent" })).toBeNull();
  });
  it("rejects a move that would duplicate an archived sibling in another language", () => {
    const base = {
      parentId: null,
      isActive: true,
      sortOrder: 0,
      isCashAccount: false,
      unit: null,
    };
    const nodes: OrganizeNode[] = [
      { ...base, id: "parent", nodeType: "accountGroup", name: "Housing" },
      { ...base, id: "rent", nodeType: "account", ...rent },
      {
        ...base,
        id: "old",
        nodeType: "account",
        parentId: "parent",
        isActive: false,
        name: "Alquiler",
      },
    ];
    expect(() =>
      planAccountMove(nodes, {
        items: [{ id: "rent", nodeType: "account" }],
        parentId: "parent",
        placement: "last",
      }),
    ).toThrow(/already exists/);
  });
});
