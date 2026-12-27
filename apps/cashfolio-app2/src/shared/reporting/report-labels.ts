import type { TFunction } from "i18next";
import {
  classificationOptions,
  type ClassificationNode,
} from "../classification/asset-class";
import {
  assetClassDisplayNames,
  translatedDefaults,
} from "../classification/asset-class-names";
import type {
  HistoryScopeOption,
  HistoryScopeSelection,
} from "./history-scope";
import {
  assetClassRowId,
  UNCLASSIFIED_ROW_ID,
} from "../accounts/account-return-groups";
import {
  unattributedAccountIds,
  type GainLossReconciliationTarget,
} from "./gain-loss-reconciliation";

function reportAccountName(
  accountId: string,
  name: string,
  t: TFunction<string>,
) {
  switch (accountId) {
    case unattributedAccountIds.missingCounterpart:
      return t("reports:unattributedMissingCounterpart");
    case unattributedAccountIds.multipleCounterparts:
      return t("reports:unattributedMultipleCounterparts");
    default:
      return name;
  }
}

export function reconciliationTargetLabel(
  { accountId, accountName, unitLabel }: GainLossReconciliationTarget,
  t: TFunction<string>,
) {
  return reportAccountName(accountId, accountName, t) + " · " + unitLabel;
}

export function reportLabels(
  nodes: readonly ClassificationNode[],
  t: TFunction<string>,
) {
  const names = assetClassDisplayNames(nodes, translatedDefaults(t));
  const unclassified = t("common:unclassified");
  const clearing = t("reports:clearing");
  function className(id: string | null, fallback = unclassified) {
    return id && id !== "unclassified"
      ? (names.get(id) ?? fallback)
      : unclassified;
  }
  function classPath(id: string | null) {
    if (!id) return unclassified;
    return (
      classificationOptions(nodes, names).find((option) => option.value === id)
        ?.label ?? unclassified
    );
  }
  function investment(key: string, label: string) {
    if (key === "managed-portfolios") return t("reports:managed");
    if (key === "unknown") return t("reports:unknownUnit");
    return label;
  }
  function returnGroup(id: string, label: string) {
    if (id === UNCLASSIFIED_ROW_ID) return unclassified;
    if (id.startsWith(assetClassRowId("")))
      return names.get(id.slice(assetClassRowId("").length)) ?? label;
    if (
      id.startsWith("__archived__:") ||
      id.startsWith("__asset_class_archived__:")
    )
      return t("common:archived");
    if (id.startsWith("__asset_class_unit__:"))
      return investment(id.split(":").at(-1)!, label);
    return label;
  }
  function labelFor(id: string, label: string) {
    if (id.startsWith("account:") || id.startsWith("gain-loss-account:"))
      return reportAccountName(id.slice(id.indexOf(":") + 1), label, t);
    if (id.startsWith("asset-class:"))
      return className(id.slice("asset-class:".length), label);
    if (
      id.startsWith("gain-loss-investment:") ||
      id.startsWith("allocation-investment:")
    )
      return investment(id.split(":").slice(2).join(":"), label);
    switch (id) {
      case "total":
        return t("reports:total");
      case "valuation":
        return t("reports:gainsLosses");
      case "group:virtual:unattributed":
      case "group:virtual:gain-loss-unattributed":
        return t("reports:unattributed");
      case "group:virtual:cash-clearing":
      case "group:virtual:transfer-clearing":
        return clearing;
      case "group:virtual:transfer-clearing:currency":
        return t("reports:currency");
      case "group:virtual:transfer-clearing:security":
        return t("reports:security");
      case "group:virtual:transfer-clearing:cryptocurrency":
        return t("reports:crypto");
      default:
        return label;
    }
  }
  function tree<T extends { id: string; label: string; children: T[] }>(
    rows: T[],
  ): T[] {
    return rows.map((row) => ({
      ...row,
      label: labelFor(row.id, row.label),
      children: tree(row.children),
    }));
  }
  function history(options: HistoryScopeOption[]) {
    const byId = new Map(options.map((o) => [o.value, o]));
    return options.map((option) => {
      const treeLabel = labelFor(
        option.value,
        option.treeLabel ?? option.label,
      );
      if (!option.treeLabel) return { ...option, label: treeLabel };
      const path = [treeLabel];
      const seen = new Set<HistoryScopeSelection>([option.value]);
      let parent = option.parentValue;
      while (parent && !seen.has(parent)) {
        seen.add(parent);
        const item = byId.get(parent);
        if (!item) break;
        path.unshift(labelFor(item.value, item.treeLabel ?? item.label));
        parent = item.parentValue;
      }
      return { ...option, treeLabel, label: path.join(" / ") };
    });
  }
  return { clearing, tree, history, returnGroup, classPath };
}
