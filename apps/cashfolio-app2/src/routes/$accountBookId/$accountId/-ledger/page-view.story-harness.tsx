import { Box, Text } from "@mantine/core";
import { useNavigate } from "@tanstack/react-router";
import { AccountType, EquityAccountSubtype } from "@/.prisma-client/enums";
import { PeriodFilterAction } from "@/components/period-filter/period-filter-action";
import { useLedgerColumnDefs } from "./page-columns";
import { LedgerPageView } from "./page-view";
import {
  createLedgerStoryAccount,
  getLedgerStoryViewData,
  type LedgerPageStoryOptions,
} from "./page-view.story-fixtures";
import {
  useLedgerStoryAccountDialogs,
  useLedgerStoryCreateDialogs,
  useLedgerStoryEditDialog,
  useLedgerStoryTransactionActions,
} from "./page-view.story-dialogs";
import { useLedgerStoryPeriod } from "./page-view.story-period";
import { createSwitcherStoryTree } from "./account-switcher.story-fixtures";
import { buildLedgerCategorySwitcherData } from "./account-switcher-data";

export function LedgerPageStoryHarness(options: LedgerPageStoryOptions) {
  const navigate = useNavigate({ from: "/$accountBookId/$accountId" });
  const { returnTarget } = options;
  const account = createLedgerStoryAccount(options);
  const isCategory =
    options.equitySubtype === EquityAccountSubtype.EXPENSE ||
    options.equitySubtype === EquityAccountSubtype.INCOME;
  const tree =
    account.type === AccountType.BALANCE
      ? createSwitcherStoryTree(account)
      : isCategory
        ? buildLedgerCategorySwitcherData({
            income: "Income",
            expenses: "Expenses",
            accounts: [
              {
                ...account,
                groupPathOrder: account.groupPathSegments.map((_, index) => ({
                  id: `current-group-${index}`,
                  sortOrder: 0,
                })),
                sortOrder: 0,
              },
              {
                ...account,
                id: "rent",
                isActive: true,
                name: "Rent",
                equityAccountSubtype: EquityAccountSubtype.EXPENSE,
                groupPathSegments: ["Housing"],
                groupPathOrder: [{ id: "housing", sortOrder: 1 }],
                sortOrder: 0,
              },
              {
                ...account,
                id: "bonus",
                isActive: true,
                name: "Bonus",
                equityAccountSubtype: EquityAccountSubtype.INCOME,
                groupPathSegments: [],
                groupPathOrder: [],
                sortOrder: 1,
              },
            ],
          })
        : undefined;
  const accountDialogs = useLedgerStoryAccountDialogs(account);
  const createDialogs = useLedgerStoryCreateDialogs(options);
  const editDialog = useLedgerStoryEditDialog(options);
  const actions = useLedgerStoryTransactionActions();
  const period = useLedgerStoryPeriod();
  const columnDefs = useLedgerColumnDefs({
    accountBookId: "storybook-book",
    hasPeriodFilter: period.hasPeriodFilter,
    referenceCurrency: null,
    isEquity: account.type === AccountType.EQUITY,
    isOpeningBalances: false,
    isIncome: false,
    isExpense: false,
    onEditClick: editDialog.onEdit,
    onRebookClick: actions.onRebook,
    onCopyClick: createDialogs.onCopy,
    onDeleteClick: actions.onDelete,
  });
  return (
    <Box style={{ display: "flex", flexDirection: "column", height: "100dvh" }}>
      <LedgerPageView
        {...getLedgerStoryViewData(account, options)}
        {...accountDialogs.props}
        {...createDialogs.props}
        {...editDialog.props}
        {...actions.props}
        columnDefs={columnDefs}
        accountSwitcher={
          tree
            ? {
                tree,
                onSelectAccount: () => {},
              }
            : undefined
        }
        returnNavigation={
          returnTarget
            ? {
                target: returnTarget,
                onReturn: () =>
                  void navigate({ href: returnTarget.href, replace: true }),
              }
            : undefined
        }
        onManageCategory={
          isCategory
            ? () =>
                void navigate({
                  to: "/$accountBookId/categories",
                  params: { accountBookId: "storybook-book" },
                  search: {
                    tab:
                      options.equitySubtype === EquityAccountSubtype.INCOME
                        ? "EQUITY-INCOME"
                        : "EQUITY-EXPENSE",
                    showArchived: !account.isActive,
                  },
                })
            : undefined
        }
        periodFilterControls={
          options.includePeriodFilterControls ? (
            <PeriodFilterAction {...period.controls} />
          ) : undefined
        }
      />
      {options.routeSmoke ? (
        <Text data-testid="router-path">{period.pathname}</Text>
      ) : null}
      {options.routeSmoke ? (
        <Text data-testid="router-search-period">
          {period.routeSearchPeriod ?? "(none)"}
        </Text>
      ) : null}
    </Box>
  );
}
