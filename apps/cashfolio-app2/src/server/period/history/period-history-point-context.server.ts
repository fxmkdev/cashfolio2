import { AccountType } from "../../../.prisma-client/enums";
import { prisma } from "../../../prisma.server";
import {
  classificationOptions,
  ASSET_CLASS_SCHEME_ID,
} from "../../../shared/classification/asset-class";
import {
  balanceAccountSelect,
  preparePeriodCommonInputs,
  readPeriodBook,
  readEquityAccounts,
  verifyPeriodRevision,
  type PeriodMetadata,
  type PeriodCommonInputs,
} from "../base-data/period-common-inputs.server";
import {
  getLegacyHoldingGainLossScope,
  type HistoryScopeOption,
} from "../../../shared/reporting/history-scope";
import { buildNetWorthHistoryScopeOptions } from "./period-history-scopes.server";

export type PeriodHistoryPointContext = PeriodMetadata & {
  assetClassScopes?: HistoryScopeOption[];
  hasCashAccounts: boolean;
  gainLossAccountScopes?: HistoryScopeOption[];
  netWorthScopes: HistoryScopeOption[];
};

export async function loadPeriodHistoryPointContext(args: {
  accountBookId: string;
}): Promise<PeriodHistoryPointContext> {
  const book = await readPeriodBook(prisma, args.accountBookId);
  const [balanceAccounts, groups] = await Promise.all([
    prisma.account.findMany({
      where: {
        accountBookId: args.accountBookId,
        type: {
          in: [AccountType.BALANCE],
        },
      },
      select: balanceAccountSelect,
    }),
    prisma.accountGroup.findMany({
      where: { accountBookId: args.accountBookId },
      select: { id: true, name: true, parentGroupId: true, type: true },
    }),
  ]);

  const classes = book.assetClasses;
  return {
    ...book,
    balanceAccounts,
    allAccountGroups: groups.map(({ id, name, parentGroupId }) => ({
      id,
      name,
      parentGroupId,
    })),
    assetClassScopes: [
      ...classificationOptions(classes).map((option) => {
        const node = classes.find((n) => n.id === option.value)!;
        return {
          value: `asset-class:${node.id}` as const,
          label: option.label,
          treeLabel: node.name,
          kind: "gainLoss" as const,
          sortOrder: node.sortOrder,
          ...(node.parentId
            ? { parentValue: `asset-class:${node.parentId}` as const }
            : {}),
        };
      }),
      {
        value: "asset-class:unclassified",
        label: "Unclassified",
        treeLabel: "Unclassified",
        kind: "gainLoss",
        sortOrder: Number.MAX_SAFE_INTEGER,
      },
    ],

    netWorthScopes: buildNetWorthHistoryScopeOptions({
      accounts: balanceAccounts,
      groups: groups.filter((group) => group.type === AccountType.BALANCE),
    }),

    gainLossAccountScopes: balanceAccounts.map((account) => ({
      value: `gain-loss-account:${account.id}`,
      label: account.id,
      kind: "gainLoss",
      legacyValues: [
        `explicit-account:${account.id}`,
        getLegacyHoldingGainLossScope(account),
      ],
    })),
    hasCashAccounts: balanceAccounts.some((account) => account.isCashAccount),
  };
}

// The context's book read precedes the account/group reads. Checking its
// revision again here fences those reads before any metadata can seed a cache.
export async function loadHistoryCommonInputs(
  context: PeriodMetadata,
): Promise<PeriodCommonInputs> {
  const { accountBookId, revision } = context;
  const [equityAccounts, assignments] = await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      await verifyPeriodRevision(tx, accountBookId, revision);
      return Promise.all([
        readEquityAccounts(tx, accountBookId),
        tx.accountClassification.findMany({
          where: { accountBookId, schemeId: ASSET_CLASS_SCHEME_ID },
          select: { accountId: true, nodeId: true },
        }),
      ]);
    },
    { isolationLevel: "RepeatableRead", timeout: 30_000 },
  );
  const byAccount = new Map(
    assignments.map((row) => [row.accountId, row.nodeId]),
  );
  const inputs = preparePeriodCommonInputs(
    context,
    context.balanceAccounts.map((account) => {
      const nodeId = byAccount.get(account.id);
      return {
        ...account,
        classifications: nodeId === undefined ? [] : [{ nodeId }],
      };
    }),
    equityAccounts,
  );
  // PeriodBaseData exposes mutable arrays for standalone reports. Guard the
  // shared arrays and rows against accidental in-place changes by a point.
  for (const values of Object.values(inputs)) {
    if (!Array.isArray(values)) continue;
    for (const row of values) if (typeof row === "object") Object.freeze(row);
    Object.freeze(values);
  }
  return Object.freeze(inputs);
}
