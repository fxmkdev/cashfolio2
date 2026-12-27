import { useTranslation } from "react-i18next";
import { useLedgerNavigationState } from "@/hooks/use-ledger-navigation-state";
import { useMemo } from "react";
import { ActionIcon, Group, Tooltip } from "@mantine/core";
import { IconSquareArrowRight } from "@tabler/icons-react";
import type {
  ColDef,
  ICellRendererParams,
  ValueGetterFunc,
} from "ag-grid-enterprise";
import type { Unit } from "@/.prisma-client/enums";
import { getUnitFilterValue } from "@/components/grid/unit-filter-value";
import {
  DATE_COLUMN,
  FORMATTED_NUMERIC_COLUMN,
} from "@/components/grid/column-types";
import { LinkAnchor } from "@/components/navigation/link-anchor";
import {
  getUniqueMultiValueFilterLabels,
  multiValueSetFilterColumn,
} from "@/components/grid/multi-value-set-filter";
import {
  getCurrencyDecimals,
  getUnitDisplayDecimals,
} from "@/shared/units/unit-format";
import type { TransactionsBookingRow, TransactionsRow } from "./-page-types";

type RebookClickArgs = {
  bookingId: string;
  transactionId: string;
  currentAccountId: string;
  bookingValue: number;
  bookingUnit: {
    unit: Unit | null;
    currency: string | null;
    cryptocurrency: string | null;
    symbol: string | null;
    tradeCurrency: string | null;
  };
};

export function getTransactionAccountFilterValues(
  accounts: Array<{ name: string }> | null | undefined,
): string[] {
  return getUniqueMultiValueFilterLabels(accounts, (account) => account.name);
}

export function getTransactionUnitIdentifierFilterValues(
  row: Pick<TransactionsRow, "unitIdentifiers"> | null | undefined,
): string[] {
  return row?.unitIdentifiers ?? [];
}

const debitAccountsFilterValueGetter: ValueGetterFunc<
  TransactionsRow,
  string[]
> = ({ data }) => getTransactionAccountFilterValues(data?.debitAccounts);

const creditAccountsFilterValueGetter: ValueGetterFunc<
  TransactionsRow,
  string[]
> = ({ data }) => getTransactionAccountFilterValues(data?.creditAccounts);

const unitIdentifiersValueGetter: ValueGetterFunc<
  TransactionsRow,
  string[]
> = ({ data }) => getTransactionUnitIdentifierFilterValues(data);

const bookingUnitValueGetter: ValueGetterFunc<
  TransactionsBookingRow,
  string
> = ({ data }) => getUnitFilterValue(data);

export function useTransactionsColumnDefs(args: {
  accountBookId: string;
  selectedPeriodValue?: string;
  referenceCurrency: string;
  onRebookClick: (args: RebookClickArgs) => void;
}): {
  columnDefs: ColDef<TransactionsRow>[];
  detailColumnDefs: ColDef<TransactionsBookingRow>[];
} {
  const {
    accountBookId,
    selectedPeriodValue,
    referenceCurrency,
    onRebookClick,
  } = args;

  const { t } = useTranslation("transactions");
  const ledgerNavigationState = useLedgerNavigationState();

  return useMemo(() => {
    const referenceCurrencyDisplayDecimals =
      getCurrencyDecimals(referenceCurrency);

    const accountSearch = (transactionId: string) => ({
      transactionId,
      period: selectedPeriodValue,
    });

    const renderAccountLinks = (
      accounts: Array<{ id: string; name: string }> | null | undefined,
      transactionId: string,
    ) => {
      if (!accounts?.length) return null;

      return accounts.map((account, index) => (
        <span key={account.id}>
          {index > 0 && ", "}
          <LinkAnchor
            to="/$accountBookId/$accountId"
            state={ledgerNavigationState}
            params={{ accountBookId, accountId: account.id }}
            search={accountSearch(transactionId)}
            size="sm"
          >
            {account.name}
          </LinkAnchor>
        </span>
      ));
    };

    const detailColumnDefs: ColDef<TransactionsBookingRow>[] = [
      {
        field: "date",
        headerName: t("date"),
        width: 110,
        type: DATE_COLUMN,
        cellDataType: "dateString",
      },
      {
        field: "account",
        headerName: t("rebook:account"),
        minWidth: 160,
        flex: 1,
        tooltip: ({ data }) => data?.account.name,
        cellRenderer: ({
          value,
          data,
        }: ICellRendererParams<
          TransactionsBookingRow,
          TransactionsBookingRow["account"]
        >) => {
          if (!value || !data) return null;
          return (
            <LinkAnchor
              to="/$accountBookId/$accountId"
              state={ledgerNavigationState}
              params={{ accountBookId, accountId: value.id }}
              search={accountSearch(data.transactionId)}
              size="sm"
            >
              {value.name}
            </LinkAnchor>
          );
        },
      },
      {
        field: "description",
        headerName: t("description"),
        minWidth: 180,
        flex: 1,
        filter: "agTextColumnFilter",
      },
      {
        colId: "unitIdentifier",
        headerName: t("unitSymbol"),
        width: 140,
        filter: "agSetColumnFilter",
        valueGetter: bookingUnitValueGetter,
      },
      {
        field: "debit",
        headerName: t("debit"),
        width: 110,
        type: FORMATTED_NUMERIC_COLUMN,
        filter: "agNumberColumnFilter",
      },
      {
        field: "credit",
        headerName: t("credit"),
        width: 110,
        type: FORMATTED_NUMERIC_COLUMN,
        filter: "agNumberColumnFilter",
      },
      {
        field: "referenceDebit",
        headerName: t("debitCurrency", { currency: referenceCurrency }),
        width: 110,
        type: FORMATTED_NUMERIC_COLUMN,
        context: {
          formattedNumeric: {
            getDisplayDecimals: () => referenceCurrencyDisplayDecimals,
          },
        },
        filter: "agNumberColumnFilter",
      },
      {
        field: "referenceCredit",
        headerName: t("creditCurrency", { currency: referenceCurrency }),
        width: 110,
        type: FORMATTED_NUMERIC_COLUMN,
        context: {
          formattedNumeric: {
            getDisplayDecimals: () => referenceCurrencyDisplayDecimals,
          },
        },
        filter: "agNumberColumnFilter",
      },
      {
        colId: "actions",
        headerName: "",
        width: 54,
        sortable: false,
        filter: false,
        resizable: false,
        suppressHeaderMenuButton: true,
        cellClass: "actions-cell",
        cellRenderer: ({
          data,
        }: ICellRendererParams<TransactionsBookingRow>) => {
          if (!data) return null;
          const isOpeningBalancesTransaction =
            data.isOpeningBalancesTransaction;
          return (
            <Group gap={4} wrap="nowrap" h="100%" align="center">
              <Tooltip
                label={
                  isOpeningBalancesTransaction
                    ? t("mutation:opening")
                    : t("rebook")
                }
              >
                <span style={{ display: "inline-flex" }}>
                  <ActionIcon
                    variant="subtle"
                    size="sm"
                    color="blue"
                    disabled={isOpeningBalancesTransaction}
                    onClick={() => {
                      if (isOpeningBalancesTransaction) return;
                      onRebookClick({
                        bookingId: data.id,
                        transactionId: data.transactionId,
                        currentAccountId: data.account.id,
                        bookingValue: data.bookingValue,
                        bookingUnit: {
                          unit: data.unit,
                          currency: data.currency,
                          cryptocurrency: data.cryptocurrency,
                          symbol: data.symbol,
                          tradeCurrency: data.tradeCurrency,
                        },
                      });
                    }}
                    aria-label={t("rebook")}
                  >
                    <IconSquareArrowRight size={16} />
                  </ActionIcon>
                </span>
              </Tooltip>
            </Group>
          );
        },
      },
    ];

    const columnDefs: ColDef<TransactionsRow>[] = [
      {
        field: "date",
        headerName: t("date"),
        width: 110,
        type: DATE_COLUMN,
        cellDataType: "dateString",
      },
      {
        field: "debitAccounts",
        headerName: t("debitAccounts"),
        minWidth: 160,
        flex: 1,
        tooltip: ({ data }) =>
          data?.debitAccounts.map((account) => account.name).join(", "),
        ...multiValueSetFilterColumn,
        filterValueGetter: debitAccountsFilterValueGetter,
        cellRenderer: ({
          value,
          data,
        }: ICellRendererParams<
          TransactionsRow,
          TransactionsRow["debitAccounts"]
        >) => {
          if (!data) return null;
          return renderAccountLinks(value, data.transactionId);
        },
      },
      {
        field: "creditAccounts",
        headerName: t("creditAccounts"),
        minWidth: 160,
        flex: 1,
        tooltip: ({ data }) =>
          data?.creditAccounts.map((account) => account.name).join(", "),
        ...multiValueSetFilterColumn,
        filterValueGetter: creditAccountsFilterValueGetter,
        cellRenderer: ({
          value,
          data,
        }: ICellRendererParams<
          TransactionsRow,
          TransactionsRow["creditAccounts"]
        >) => {
          if (!data) return null;
          return renderAccountLinks(value, data.transactionId);
        },
      },
      {
        field: "description",
        headerName: t("description"),
        minWidth: 220,
        flex: 2,
        filter: "agTextColumnFilter",
      },
      {
        colId: "unitIdentifiers",
        headerName: t("unitSymbol"),
        width: 140,
        ...multiValueSetFilterColumn,
        valueGetter: unitIdentifiersValueGetter,
      },
      {
        field: "originalAmount",
        headerName: t("amount"),
        width: 110,
        type: FORMATTED_NUMERIC_COLUMN,
        context: {
          formattedNumeric: {
            getDisplayDecimals: ({ data }: { data: unknown }) => {
              const row = data as TransactionsRow | undefined;
              return getUnitDisplayDecimals({
                unit: row?.originalAmountUnit,
                currency: row?.originalAmountCurrency,
                cryptocurrency: row?.originalAmountCryptocurrency,
              });
            },
          },
        },
        filter: "agNumberColumnFilter",
      },
      {
        field: "referenceAmount",
        headerName: t("amountCurrency", { currency: referenceCurrency }),
        width: 130,
        type: FORMATTED_NUMERIC_COLUMN,
        context: {
          formattedNumeric: {
            getDisplayDecimals: () => referenceCurrencyDisplayDecimals,
          },
        },
        filter: "agNumberColumnFilter",
      },
    ];

    return { columnDefs, detailColumnDefs };
  }, [
    accountBookId,
    onRebookClick,
    referenceCurrency,
    selectedPeriodValue,
    t,
    ledgerNavigationState,
  ]);
}
