import type { BookNames } from "@/shared/accounts/book-names";
import type { TreeNodeData } from "@mantine/core";
import { AccountType } from "@/.prisma-client/enums";
import { sortAccountHierarchyNodes } from "@/shared/accounts/account-hierarchy-order";
import {
  isExpenseAccount,
  isIncomeAccount,
} from "@/shared/accounts/account-utils";
import type { LedgerAccountOptionSource } from "./page-types";

type NavigationAccount = {
  id: string;
  name: string;
  type: AccountType;
  groupId: string | null;
  isActive: boolean;
  sortOrder: number | null;
};

export type NavigationGroup = {
  id: string;
  name: string;
  parentGroupId: string | null;
  isActive: boolean;
  sortOrder: number | null;
};

type NavigationNode = {
  id: string;
  isActive: boolean;
  nodeType: "account" | "accountGroup";
  parentId: string | undefined;
  name: string;
  displayName?: string;
  sortOrder: number | null;
};

export type LedgerAccountSwitcherData = {
  kind: "accounts" | "categories";
  data: TreeNodeData[];
  accountIds: Set<string>;
  archivedAccountIds: Set<string>;
  ancestorsByAccountId: Map<string, string[]>;
};

export function buildLedgerAccountSwitcherData({
  accounts,
  groups,
  names,
}: {
  names?: BookNames;
  accounts: NavigationAccount[];
  groups: NavigationGroup[];
}): LedgerAccountSwitcherData {
  const financialAccounts = accounts.filter(
    (account) => account.type === AccountType.BALANCE,
  );
  const groupsById = new Map(groups.map((group) => [group.id, group]));
  const neededGroupIds = new Set<string>();
  for (const account of financialAccounts) {
    let groupId = account.groupId;
    while (groupId && groupsById.has(groupId) && !neededGroupIds.has(groupId)) {
      neededGroupIds.add(groupId);
      groupId = groupsById.get(groupId)!.parentGroupId;
    }
  }
  const groupValue = (id: string | null) => (id ? `group:${id}` : undefined);
  const nodes: NavigationNode[] = [
    ...groups
      .filter((group) => neededGroupIds.has(group.id))
      .map((group): NavigationNode => ({
        ...group,
        name: names?.group(group.id, group.name) ?? group.name,
        id: groupValue(group.id)!,
        parentId: groupValue(group.parentGroupId),
        nodeType: "accountGroup",
      })),
    ...financialAccounts.map((account): NavigationNode => ({
      ...account,
      name: names?.account(account.id, account.name) ?? account.name,
      parentId: groupValue(account.groupId),
      nodeType: "account",
    })),
  ];
  return buildSwitcherTree("accounts", nodes, names);
}

type NavigationCategory = Pick<
  LedgerAccountOptionSource,
  | "id"
  | "name"
  | "type"
  | "equityAccountSubtype"
  | "isActive"
  | "sortOrder"
  | "groupPathOrder"
  | "groupPathSegments"
>;

export function buildLedgerCategorySwitcherData({
  accounts,
  names,
  income,
  expenses,
}: {
  accounts: NavigationCategory[];
  names?: BookNames;
  income: string;
  expenses: string;
}): LedgerAccountSwitcherData {
  const groups = new Map<string, NavigationNode>();
  const categories: NavigationNode[] = [];
  for (const account of accounts) {
    const isIncome = isIncomeAccount(account);
    if (!account.isActive || (!isIncome && !isExpenseAccount(account)))
      continue;
    const root = isIncome ? "root:income" : "root:expenses";
    groups.set(root, {
      id: root,
      isActive: true,
      name: isIncome ? income : expenses,
      parentId: undefined,
      sortOrder: isIncome ? 0 : 1,
      nodeType: "accountGroup",
    });
    let parentId = root;
    for (const [index, group] of account.groupPathOrder.entries()) {
      const id = `${root}:group:${group.id}`;
      const name = account.groupPathSegments[index]!;
      groups.set(id, {
        id,
        isActive: names?.groups.get(group.id)?.isActive ?? true,
        parentId,
        nodeType: "accountGroup",
        sortOrder: group.sortOrder,
        name,
        displayName: names?.group(group.id, name),
      });
      parentId = id;
    }
    categories.push({
      id: account.id,
      isActive: account.isActive,
      parentId,
      nodeType: "account",
      sortOrder: account.sortOrder,
      name: account.name,
      displayName: names?.account(account.id, account.name),
    });
  }
  return buildSwitcherTree(
    "categories",
    [...groups.values(), ...categories],
    names,
  );
}

function buildSwitcherTree(
  kind: LedgerAccountSwitcherData["kind"],
  hierarchy: NavigationNode[],
  names?: BookNames,
): LedgerAccountSwitcherData {
  // Categories breaks sort-order ties by stored name before translating labels.
  const nodes = sortAccountHierarchyNodes(hierarchy);
  const parentIdById = new Map(nodes.map((node) => [node.id, node.parentId]));
  const treeNodeById = new Map<string, TreeNodeData>(
    nodes.map((node) => [
      node.id,
      { value: node.id, label: node.displayName ?? node.name },
    ]),
  );
  const data: TreeNodeData[] = [];
  const ancestorsByAccountId = new Map<string, string[]>();
  const archivedAccountIds = new Set<string>();

  for (const node of nodes) {
    const treeNode = treeNodeById.get(node.id)!;
    const ancestors: string[] = [];
    let parentId = node.parentId;
    while (parentId && treeNodeById.has(parentId)) {
      ancestors.unshift(parentId);
      parentId = parentIdById.get(parentId);
    }
    const account = names?.accounts.get(node.id);
    const aliases =
      names && account
        ? names.aliases([...names.accountPath(node.id), account])
        : [];
    treeNode.nodeProps = {
      archived: !node.isActive,
      searchLabel:
        [...ancestors, node.id]
          .map((id) => treeNodeById.get(id)!.label)
          .join(" / ") + (aliases.length ? "\n" + aliases.join("\n") : ""),
    };
    if (node.nodeType === "account") {
      ancestorsByAccountId.set(node.id, ancestors);
      if (!node.isActive) archivedAccountIds.add(node.id);
    }
    const parent = node.parentId && treeNodeById.get(node.parentId);
    if (parent) {
      parent.children ??= [];
      parent.children.push(treeNode);
    } else {
      data.push(treeNode);
    }
  }

  return {
    kind,
    data,
    accountIds: new Set(ancestorsByAccountId.keys()),
    archivedAccountIds,
    ancestorsByAccountId,
  };
}

export function filterLedgerAccountNode(query: string, node: TreeNodeData) {
  return String(node.nodeProps?.searchLabel ?? node.label)
    .toLowerCase()
    .includes(query.trim().toLowerCase());
}

export function filterLedgerAccounts(
  tree: LedgerAccountSwitcherData,
  query: string,
  showArchived: boolean,
) {
  let archivedMatchCount = 0;
  function filterBranch(nodes: TreeNodeData[]): TreeNodeData[] {
    const visible: TreeNodeData[] = [];
    for (const node of nodes) {
      if (node.children) {
        const children = filterBranch(node.children);
        if (children.length) visible.push({ ...node, children });
        continue;
      }
      // Each account's search label includes its full path and aliases.
      if (!filterLedgerAccountNode(query, node)) continue;
      if (tree.archivedAccountIds.has(node.value)) {
        archivedMatchCount++;
        if (!showArchived) continue;
      }
      visible.push(node);
    }
    return visible;
  }
  const data = filterBranch(tree.data);
  return { data, archivedMatchCount };
}
