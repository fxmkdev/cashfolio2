import type { TFunction } from "i18next";
import {
  classificationOptions,
  type ClassificationNode,
} from "@/shared/classification/asset-class";
import { getGainLossInvestmentGroup } from "@/shared/classification/investment-group";
import type { TreeRow } from "./rows";
import {
  assetClassRowId,
  UNCLASSIFIED_ROW_ID,
  unitRowId,
  archivedUnitGroupRowId,
} from "@/shared/accounts/account-return-groups";
export {
  assetClassRowId,
  UNCLASSIFIED_ROW_ID,
  unitRowId,
  archivedClassRowId,
} from "@/shared/accounts/account-return-groups";

function heading(
  id: string,
  name: string,
  parentId: string | undefined,
  kind: NonNullable<TreeRow["presentationKind"]>,
): TreeRow {
  return {
    id,
    name,
    parentId,
    presentationKind: kind,
    nodeType: "accountGroup",
    type: "BALANCE",
    equityAccountSubtype: null,
    isVirtualArchivedGroup: kind === "archived",
    isActive: kind !== "archived",
    groupId: undefined,
    sortOrder: null,
    unit: null,
    currency: null,
    cryptocurrency: null,
    symbol: null,
    tradeCurrency: null,
    balance: null,
    balanceInReferenceCurrency: null,
    openingBalance: null,
    deletable: false,
    deleteDisabledReason: undefined,
    archivable: false,
    archiveDisabledReason: undefined,
    unarchivable: false,
    unarchiveDisabledReason: undefined,
  };
}

function getOriginalAccountGroupPath(
  account: TreeRow,
  groups: Map<string, TreeRow>,
): string[] {
  const path: string[] = [];
  const seen = new Set<string>();
  let group = account.groupId ? groups.get(account.groupId) : undefined;
  while (group && !seen.has(group.id)) {
    seen.add(group.id);
    path.unshift(group.name);
    const parent =
      group.persistedParentId === undefined
        ? group.parentId
        : group.persistedParentId;
    group = parent ? groups.get(parent) : undefined;
  }
  return path;
}

type UnitGroup = {
  id: string;
  parentId: string;
  key: string;
  label: string;
  accounts: TreeRow[];
};

function appendUnitGroups(result: TreeRow[], units: Map<string, UnitGroup>) {
  const orderedUnits = [...units.values()].sort(
    (a, b) =>
      a.label.localeCompare(b.label, "en") ||
      a.key.localeCompare(b.key, "en") ||
      a.id.localeCompare(b.id),
  );
  const archivedClassParents = new Set<string>();
  for (const unit of orderedUnits) {
    const hasActiveAccounts = unit.accounts.some((account) => account.isActive);
    const archivedId = archivedUnitGroupRowId(
      unit.parentId,
      unit.id,
      hasActiveAccounts,
    );
    const parentId = hasActiveAccounts ? unit.parentId : archivedId;
    if (!hasActiveAccounts && !archivedClassParents.has(parentId)) {
      result.push(heading(parentId, "Archived", unit.parentId, "archived"));
      archivedClassParents.add(parentId);
    }
    result.push(heading(unit.id, unit.label, parentId, "unit"));
    unit.accounts.sort(
      (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
    );
    result.push(
      ...unit.accounts
        .filter((account) => account.isActive || !hasActiveAccounts)
        .map((account) => ({ ...account, parentId: unit.id })),
    );
    const archived = unit.accounts.filter((account) => !account.isActive);
    if (hasActiveAccounts && archived.length)
      result.push(
        heading(archivedId, "Archived", unit.id, "archived"),
        ...archived.map((account) => ({
          ...account,
          parentId: archivedId,
        })),
      );
  }
}

function classHeadings(
  classes: readonly ClassificationNode[],
  occupied: Set<string>,
) {
  return classes
    .filter((node) => occupied.has(node.id))
    .map((node) =>
      heading(
        assetClassRowId(node.id),
        node.name,
        node.parentId ? assetClassRowId(node.parentId) : undefined,
        "assetClass",
      ),
    );
}

/** Project only account leaves; original groups are used solely for name context. */
export function buildAssetClassTree(
  rows: TreeRow[],
  classes: readonly ClassificationNode[],
  t?: TFunction<"common">,
): TreeRow[] {
  const groups = new Map(
    rows
      .filter(
        (row) => row.nodeType === "accountGroup" && !row.isVirtualArchivedGroup,
      )
      .map((row) => [row.id, row]),
  );
  const classById = new Map(classes.map((node) => [node.id, node]));
  const orderedClasses = classificationOptions(classes).map((node) =>
    classById.get(node.value)!,
  );
  const validIds = new Set(orderedClasses.map((node) => node.id));
  const units = new Map<string, UnitGroup>();
  const occupied = new Set<string>();
  for (const account of rows) {
    if (account.nodeType !== "account") continue;
    const classId =
      account.assetClassId && validIds.has(account.assetClassId)
        ? account.assetClassId
        : null;
    let node = classId ? classById.get(classId) : undefined;
    while (node && !occupied.has(node.id)) {
      occupied.add(node.id);
      node = node.parentId ? classById.get(node.parentId) : undefined;
    }
    const parentId = classId ? assetClassRowId(classId) : UNCLASSIFIED_ROW_ID;
    const investment = getGainLossInvestmentGroup(account);
    const id = unitRowId(parentId, investment.key);
    const unit: UnitGroup = units.get(id) ?? {
      id,
      parentId,
      ...investment,
      label:
        investment.key === "managed-portfolios" && t
          ? t("accounts:totalAccounts")
          : investment.key === "unknown" && t
            ? t("accounts:unknownUnit")
            : investment.label,
      accounts: [],
    };
    unit.accounts.push({
      ...account,
      accountGroupPath: getOriginalAccountGroupPath(account, groups),
    });
    units.set(id, unit);
  }
  const result = classHeadings(orderedClasses, occupied);
  if ([...units.values()].some((unit) => unit.parentId === UNCLASSIFIED_ROW_ID))
    result.push(
      heading(
        UNCLASSIFIED_ROW_ID,
        t?.("unclassified") ?? "Unclassified",
        undefined,
        "unclassified",
      ),
    );
  appendUnitGroups(result, units);
  return result;
}
