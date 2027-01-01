import type { BookNames } from "@/shared/accounts/book-names";
import type { TreeNodeData } from "@mantine/core";
import { AccountType } from "@/.prisma-client/enums";
import { sortAccountHierarchyNodes } from "@/shared/accounts/account-hierarchy-order";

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
  sortOrder: number | null;
};

export type LedgerAccountSwitcherData = {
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
  const nodes = sortAccountHierarchyNodes<NavigationNode>([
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
  ]);
  const parentIdById = new Map(nodes.map((node) => [node.id, node.parentId]));
  const treeNodeById = new Map<string, TreeNodeData>(
    nodes.map((node) => [node.id, { value: node.id, label: node.name }]),
  );
  const data: TreeNodeData[] = [];
  const ancestorsByAccountId = new Map<string, string[]>();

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
    data,
    accountIds: new Set(financialAccounts.map((account) => account.id)),
    archivedAccountIds: new Set(
      financialAccounts
        .filter((account) => !account.isActive)
        .map((account) => account.id),
    ),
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
