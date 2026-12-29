import type { Prisma } from "../../../.prisma-client/client";
import { prisma } from "../../../prisma.server";
import type { Unit } from "../../../.prisma-client/enums";
import type { AccountTreeMetadata } from "./tree-data.server";
import {
  createGroupPathNodesResolver,
  createGroupPathSegmentsResolver,
} from "../../../shared/accounts/group-path";
import { filterGroupsForAccountState } from "./tree-rows.server";
import type { AccountState, ExistingNode } from "./types";

type SelectorMetadata = {
  accounts: Pick<
    AccountTreeMetadata["accounts"][number],
    "id" | "name" | "groupId" | "type" | "unit" | "isActive"
  >[];
  accountGroups: AccountTreeMetadata["accountGroups"];
};

export async function fetchAccountList(
  accountBookId: string,
  db: Pick<Prisma.TransactionClient, "account" | "accountGroup">,
) {
  const [accounts, accountGroups] = await Promise.all([
    db.account.findMany({
      where: { accountBookId },
      include: { group: true },
      orderBy: { name: "asc" },
    }),
    db.accountGroup.findMany({
      where: { accountBookId },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);
  return { accounts, accountGroups };
}

export function projectAccountList({
  accounts,
  accountGroups,
}: Awaited<ReturnType<typeof fetchAccountList>>) {
  const resolveGroupPath = createGroupPathNodesResolver(accountGroups);
  return accounts
    .map((a) => {
      const groups = a.groupId ? resolveGroupPath(a.groupId) : [];
      const groupPathSegments = groups.map((group) => group.name);

      return {
        ...a,
        groupPath: groupPathSegments.join(" / "),
        groupPathSegments,
        groupPathOrder: groups.map(({ id, sortOrder }) => ({
          id,
          sortOrder: sortOrder ?? null,
        })),
      };
    })
    .toSorted((a, b) =>
      `${a.groupPath} / ${a.name}`.localeCompare(`${b.groupPath} / ${b.name}`),
    );
}

export async function queryAccountGroups(
  accountBookId: string,
  accountState: AccountState = "active",
  metadata?: SelectorMetadata,
) {
  const groups = metadata
    ? metadata.accountGroups.filter(
        (group) => accountState !== "active" || group.isActive,
      )
    : await prisma.accountGroup.findMany({
        where:
          accountState === "active"
            ? { accountBookId, isActive: true }
            : { accountBookId },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      });
  const accounts =
    accountState === "inactive"
      ? metadata
        ? metadata.accounts.filter((account) => !account.isActive)
        : await prisma.account.findMany({
            where: { accountBookId, isActive: false },
            select: { id: true, groupId: true },
          })
      : [];
  const filteredGroups = filterGroupsForAccountState({
    accountState,
    accountGroups: groups.map((group) => ({
      id: group.id,
      name: group.name,
      type: group.type,
      equityAccountSubtype: group.equityAccountSubtype,
      isCashAccount: group.isCashAccount,
      parentGroupId: group.parentGroupId,
      isActive: group.isActive,
      sortOrder: group.sortOrder,
    })),
    accounts,
  });
  const resolveGroupPathSegments = createGroupPathSegmentsResolver(groups);
  return filteredGroups
    .map((group) => {
      const pathSegments = resolveGroupPathSegments(group.id);

      return {
        value: group.id,
        label: pathSegments.join(" / "),
        type: group.type,
        equityAccountSubtype: group.equityAccountSubtype,
        isCashAccount: group.isCashAccount,
        parentGroupId: group.parentGroupId,
        treePath: pathSegments.slice(0, -1),
        treeLabel: group.name,
      };
    })
    .toSorted((a, b) => a.label.localeCompare(b.label));
}

export async function queryExistingNodes(
  accountBookId: string,
  accountState: AccountState = "active",
  metadata?: SelectorMetadata,
) {
  const [accounts, accountGroups] = await Promise.all([
    metadata
      ? metadata.accounts.filter(
          (account) =>
            accountState === "all" ||
            account.isActive === (accountState === "active"),
        )
      : prisma.account.findMany({
          where: {
            accountBookId,
            ...(accountState === "all"
              ? {}
              : { isActive: accountState === "active" }),
          },
          select: {
            id: true,
            name: true,
            groupId: true,
            type: true,
            unit: true,
          },
        }),
    metadata
      ? metadata.accountGroups.filter(
          (group) => accountState !== "active" || group.isActive,
        )
      : prisma.accountGroup.findMany({
          where:
            accountState === "active"
              ? { accountBookId, isActive: true }
              : { accountBookId },
          select: {
            id: true,
            name: true,
            parentGroupId: true,
            type: true,
            equityAccountSubtype: true,
            isCashAccount: true,
            isActive: true,
            sortOrder: true,
          },
        }),
  ]);
  const filteredAccountGroups = filterGroupsForAccountState({
    accountState,
    accountGroups: accountGroups.map((group) => ({
      id: group.id,
      name: group.name,
      type: group.type,
      equityAccountSubtype: group.equityAccountSubtype,
      isCashAccount: group.isCashAccount,
      parentGroupId: group.parentGroupId,
      isActive: group.isActive,
      sortOrder: group.sortOrder,
    })),
    accounts,
  });

  return [
    ...accounts.map((account): ExistingNode => ({
      id: account.id,
      name: account.name,
      nodeType: "account",
      groupId: account.groupId ?? undefined,
      type: account.type,
      unit: account.unit as Unit | null,
    })),
    ...filteredAccountGroups.map((group): ExistingNode => ({
      id: group.id,
      name: group.name,
      nodeType: "accountGroup",
      parentId: group.parentGroupId ?? undefined,
      type: group.type,
    })),
  ];
}
