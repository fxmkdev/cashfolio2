import type { TFunction } from "i18next";
import { getUnitFilterValue } from "@/components/grid/unit-filter-value";
import type { ClassificationNode } from "@/shared/classification/asset-class";
import { getAccountTrackingMethodLabel } from "@/shared/accounts/account-tracking-method";
import {
  addSetFilterOption,
  buildHierarchySetFilterOptions,
  SET_FILTER_SPECIAL,
  setFilterEntityKey,
  type SetFilterOptions,
} from "@/components/grid/set-filter";
import type { TreeRow } from "./rows";

export type AccountFilterDimension =
  "unitIdentifier" | "assetClass" | "path" | "trackingMethod";
export type AccountFilterContext = Record<
  AccountFilterDimension,
  { options: SetFilterOptions; valuesByAccountId: Map<string, string[]> }
>;

function emptyDimension(): AccountFilterContext[AccountFilterDimension] {
  return {
    options: { values: [], paths: new Map(), labels: new Map() },
    valuesByAccountId: new Map(),
  };
}

function getMixedAncestors(
  row: TreeRow,
  displayedById: ReadonlyMap<string, TreeRow>,
) {
  const mixed = { assetClass: false, trackingMethod: false };
  const seen = new Set<string>([row.id]);
  let parent = row.parentId ? displayedById.get(row.parentId) : undefined;
  while (parent && !seen.has(parent.id)) {
    seen.add(parent.id);
    mixed.assetClass ||= parent.groupAssetClass === "Mixed";
    mixed.trackingMethod ||= parent.groupTrackingMethod === "Mixed";
    parent = parent.parentId ? displayedById.get(parent.parentId) : undefined;
  }
  return mixed;
}

export function buildAccountFilterContext(
  sourceRows: readonly TreeRow[],
  displayedRows: readonly TreeRow[],
  classes: readonly ClassificationNode[],
  t?: TFunction<"common">,
): AccountFilterContext {
  const context: AccountFilterContext = {
    unitIdentifier: emptyDimension(),
    assetClass: emptyDimension(),
    path: emptyDimension(),
    trackingMethod: emptyDimension(),
  };
  const classesById = new Map(classes.map((node) => [node.id, node]));
  const groups = sourceRows.filter(
    (row) => row.nodeType === "accountGroup" && !row.isVirtualArchivedGroup,
  );
  const groupIds = new Set(groups.map((row) => row.id));
  const displayedById = new Map(displayedRows.map((row) => [row.id, row]));
  const usedClasses = new Set<string>();
  const usedGroups = new Set<string>();

  for (const row of displayedRows) {
    if (row.nodeType !== "account") continue;
    const unit = getUnitFilterValue(row);
    context.unitIdentifier.valuesByAccountId.set(row.id, unit ? [unit] : []);
    const classId =
      row.assetClassId && classesById.has(row.assetClassId)
        ? row.assetClassId
        : null;
    if (classId) usedClasses.add(classId);
    const groupId =
      row.groupId && groupIds.has(row.groupId) ? row.groupId : null;
    if (groupId) usedGroups.add(groupId);
    const classValues = [
      classId ? setFilterEntityKey(classId) : SET_FILTER_SPECIAL.unclassified,
    ];
    const trackingValues: string[] = [row.trackingMethod ?? "INDIVIDUAL_UNITS"];
    const mixed = getMixedAncestors(row, displayedById);
    if (mixed.assetClass) classValues.push(SET_FILTER_SPECIAL.mixed);
    if (mixed.trackingMethod) trackingValues.push(SET_FILTER_SPECIAL.mixed);
    context.assetClass.valuesByAccountId.set(row.id, classValues);
    context.trackingMethod.valuesByAccountId.set(row.id, trackingValues);
    context.path.valuesByAccountId.set(row.id, [
      groupId ? setFilterEntityKey(groupId) : SET_FILTER_SPECIAL.topLevel,
    ]);
  }

  populateFilterOptions(context, groups, classes, usedClasses, usedGroups, t);
  return context;
}

function trackingLabel(value: string, t?: TFunction<"common">) {
  if (value === SET_FILTER_SPECIAL.mixed) return t?.("mixed") ?? "Mixed";
  if (!t)
    return getAccountTrackingMethodLabel(value as TreeRow["trackingMethod"]);
  return value === "INDIVIDUAL_UNITS" ? t("individualUnits") : t("totalValue");
}

function populateFilterOptions(
  context: AccountFilterContext,
  groups: readonly TreeRow[],
  classes: readonly ClassificationNode[],
  usedClasses: ReadonlySet<string>,
  usedGroups: ReadonlySet<string>,
  t?: TFunction<"common">,
) {
  context.assetClass.options = buildHierarchySetFilterOptions(
    classes,
    usedClasses,
    t?.("direct"),
  );
  context.path.options = buildHierarchySetFilterOptions(
    groups.map((row) => ({
      id: row.id,
      name: row.name,
      parentId:
        row.persistedParentId !== undefined
          ? row.persistedParentId
          : (row.parentId ?? null),
      sortOrder: row.sortOrder ?? 0,
    })),
    usedGroups,
    t?.("direct"),
  );
  for (const dimension of ["assetClass", "path"] as const) {
    const specials = new Set(
      [...context[dimension].valuesByAccountId.values()].flat(),
    );
    for (const [key, label] of [
      [SET_FILTER_SPECIAL.unclassified, t?.("unclassified") ?? "Unclassified"],
      [SET_FILTER_SPECIAL.topLevel, t?.("topLevel") ?? "Top Level"],
      [SET_FILTER_SPECIAL.mixed, t?.("mixed") ?? "Mixed"],
    ]) {
      if (specials.has(key))
        addSetFilterOption(context[dimension].options, key, label);
    }
  }
  for (const dimension of ["unitIdentifier", "trackingMethod"] as const) {
    const values = new Set(
      [...context[dimension].valuesByAccountId.values()].flat(),
    );
    for (const value of [...values].sort()) {
      addSetFilterOption(
        context[dimension].options,
        value,
        dimension === "unitIdentifier" ? value : trackingLabel(value, t),
      );
    }
  }
}
