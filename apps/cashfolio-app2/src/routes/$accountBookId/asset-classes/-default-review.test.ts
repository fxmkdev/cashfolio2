import { expect, it } from "vitest";
import { defaultAssetClassNodes } from "@/shared/classification/asset-class";
import { missingAssetClasses } from "@/shared/classification/asset-class-defaults";
import { reviewGroups, toggleDefault } from "./-default-review";

it("shows every missing default once, including blocked branches", () => {
  const missing = missingAssetClasses(
    [
      {
        id: "custom",
        name: "Aktien",
        usesDefaultName: false,
        sortOrder: 0,
        parentId: null,
      },
    ],
    ["en", "de"],
  );
  const options = reviewGroups(missing).flatMap((group) => group.options);
  expect(options.map((item) => item.node.id).sort()).toEqual(
    defaultAssetClassNodes.map((node) => node.id).sort(),
  );
  expect(
    options.find((item) => item.node.id === "PRIVATE_EQUITY")?.blockedByParent,
  ).toBe(true);
});

it("selects every required ancestor and clears all dependent levels", () => {
  const catalog = ["root", "child", "leaf"].map((id, i, ids) => ({
    id,
    name: id,
    parentId: ids[i - 1] ?? null,
    usesDefaultName: true,
    sortOrder: 0,
  }));
  const missing = catalog.map((node) => ({ node, blockedByParent: false }));
  const [{ options }] = reviewGroups(missing, catalog);
  expect(options.map((item) => item.depth)).toEqual([0, 1, 2]);
  const selected = toggleDefault([], options, options[2], true);
  expect([...selected]).toEqual(["root", "child", "leaf"]);
  expect([...toggleDefault([...selected], options, options[0], false)]).toEqual(
    [],
  );
  // An existing child may have been moved elsewhere. It ends the dependency chain.
  const [, existing] = reviewGroups([missing[0], missing[2]], catalog);
  expect(existing.id).toBe("child");
  expect(existing.options[0]).toMatchObject({ depth: 1, required: [] });
});
