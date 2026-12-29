import { enabledLanguages } from "../../users/language.server";
import { withNameTranslations } from "../../shared/name-translations";
import {
  readAccountBookInput,
  readAccountInput,
} from "../read-input-validation";
import {
  readAccountSelectorsInput,
  readAccountsScopeInput,
  readAccountTreeInput,
} from "./queries/input";
import { startReadBudget } from "../resource-context.server";
import { createServerFn } from "@tanstack/react-start";
import { prisma } from "../../prisma.server";
import { AccountType, EquityAccountSubtype } from "../../.prisma-client/enums";
import { ensureAuthorizedForAccountBookId } from "../../account-books/functions.server";

import {
  fetchAccountList,
  projectAccountList,
  queryAccountGroups,
  queryExistingNodes,
} from "./queries/selectors.server";
import { queryActiveAccountBookUnitUsage } from "./queries/unit-usage.server";
import { queryAccountTreeData } from "./queries/tree.server";
import { queryLedgerAccountActionData } from "./queries/ledger-actions.server";
import { queryAccountReferenceBalances } from "./queries/reference-balances.server";
import { queryAccountsPageData } from "./queries/page.server";

export const getBookNames = createServerFn({ method: "GET" })
  .validator(readAccountBookInput)
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    const where = { accountBookId: data.accountBookId };
    const fields = { id: true, name: true, nameTranslations: true } as const;
    const [accounts, groups] = await Promise.all([
      prisma.account.findMany({ where, select: { ...fields, groupId: true } }),
      prisma.accountGroup.findMany({
        where,
        select: { ...fields, parentGroupId: true, isActive: true },
      }),
    ]);
    const languages = enabledLanguages();
    const namedAccounts = accounts.map(withNameTranslations);
    const namedGroups = groups.map(withNameTranslations);
    // Even untranslated accounts need their group IDs when a path contains
    // a translated name or an archived group.
    const hasNames = (item: { nameTranslations: object }) =>
      Object.keys(item.nameTranslations).length > 0;
    if (
      !namedAccounts.some(hasNames) &&
      !namedGroups.some((group) => hasNames(group) || !group.isActive)
    )
      return { languages, accounts: [], groups: [] };
    return { languages, accounts: namedAccounts, groups: namedGroups };
  });

export const getAccounts = createServerFn({ method: "GET" })
  .validator(readAccountBookInput)
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    return projectAccountList(
      await fetchAccountList(data.accountBookId, prisma),
    );
  });

export const getAccountNavigationGroups = createServerFn({ method: "GET" })
  .validator((data: { accountBookId: string }) => readAccountBookInput(data))
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    return prisma.accountGroup.findMany({
      where: { accountBookId: data.accountBookId, type: AccountType.BALANCE },
      select: {
        id: true,
        name: true,
        parentGroupId: true,
        isActive: true,
        sortOrder: true,
      },
    });
  });

export const getAccountGroups = createServerFn({ method: "GET" })
  .validator(readAccountSelectorsInput)
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    return queryAccountGroups(data.accountBookId, data.accountState);
  });

export const getExistingNodes = createServerFn({ method: "GET" })
  .validator(readAccountSelectorsInput)
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    return queryExistingNodes(data.accountBookId, data.accountState);
  });

export const getActiveAccountBookUnitUsage = createServerFn({ method: "GET" })
  .validator(readAccountBookInput)
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    return queryActiveAccountBookUnitUsage(data.accountBookId);
  });

export const getAccountTreeData = createServerFn({ method: "GET" })
  .validator(readAccountTreeInput)
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    startReadBudget();
    return queryAccountTreeData(data);
  });

export const getAccountsPageData = createServerFn({ method: "GET" })
  .validator(readAccountsScopeInput)
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    startReadBudget();
    return queryAccountsPageData(data);
  });

export const getLedgerAccountActionData = createServerFn({ method: "GET" })
  .validator(readAccountInput)
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    startReadBudget();
    return queryLedgerAccountActionData(data);
  });

export const getAccountReferenceBalances = createServerFn({ method: "GET" })
  .validator(readAccountsScopeInput)
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    startReadBudget();
    return queryAccountReferenceBalances(data);
  });

export const getGainLossEquityAccountId = createServerFn({ method: "GET" })
  .validator(readAccountBookInput)
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    const account = await prisma.account.findFirst({
      where: {
        accountBookId: data.accountBookId,
        type: AccountType.EQUITY,
        equityAccountSubtype: EquityAccountSubtype.GAIN_LOSS,
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true },
    });

    return account?.id ?? null;
  });
