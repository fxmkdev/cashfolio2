import { nameAliases } from "../name-translations";
import type { BookNames } from "../accounts/book-names";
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
  book?: BookNames,
) {
  switch (accountId) {
    case unattributedAccountIds.missingCounterpart:
      return t("reports:unattributedMissingCounterpart");
    case unattributedAccountIds.multipleCounterparts:
      return t("reports:unattributedMultipleCounterparts");
    default:
      return book?.account(accountId, name) ?? name;
  }
}

export function reconciliationTargetLabel(
  { accountId, accountName, unitLabel }: GainLossReconciliationTarget,
  t: TFunction<string>,
  book?: BookNames,
) {
  return reportAccountName(accountId, accountName, t, book) + " · " + unitLabel;
}

export function reportLabels(
  nodes: readonly ClassificationNode[],
  t: TFunction<string>,
  book?: BookNames,
) {
  const names = assetClassDisplayNames(
    nodes,
    translatedDefaults(t),
    book?.language,
  );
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
    return book?.group(id, label) ?? label;
  }
  function labelFor(id: string, label: string) {
    if (id.startsWith("account:") || id.startsWith("gain-loss-account:"))
      return reportAccountName(id.slice(id.indexOf(":") + 1), label, t, book);
    if (id.startsWith("group:") && !id.startsWith("group:virtual:"))
      return book?.group(id.slice(6), label) ?? label;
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
  function tree<
    T extends {
      id: string;
      label: string;
      children: T[];
      accountGroupPath?: string[];
    },
  >(rows: T[]): T[] {
    return rows.map((row) => {
      const accountId = row.id.slice(row.id.indexOf(":") + 1);
      const path =
        row.accountGroupPath && book?.accounts.has(accountId)
          ? book.pathLabels(book.accountPath(accountId))
          : undefined;
      return {
        ...row,
        label: labelFor(row.id, row.label),
        ...(path ? { accountGroupPath: path } : {}),
        children: tree(row.children),
      };
    });
  }
  const classes = new Map(nodes.map((node) => [node.id, node]));
  function searchAliases(scope: string) {
    const id = scope.slice(scope.indexOf(":") + 1);
    const item =
      scope.startsWith("account:") || scope.startsWith("gain-loss-account:")
        ? book?.accounts.get(id)
        : scope.startsWith("group:")
          ? book?.groups.get(id)
          : scope.startsWith("asset-class:")
            ? classes.get(id)
            : undefined;
    return item?.nameTranslations ? nameAliases(item) : [];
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
  return {
    clearing,
    tree,
    history,
    returnGroup,
    classPath,
    labelFor,
    searchAliases,
    account: (id: string, name: string) => reportAccountName(id, name, t, book),
  };
}
