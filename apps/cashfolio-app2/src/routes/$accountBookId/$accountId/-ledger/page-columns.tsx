import { useTranslation } from "react-i18next";
import { useLedgerNavigationState } from "@/hooks/use-ledger-navigation-state";
import { useMemo } from "react";
import type {
  ColDef,
  ICellRendererParams,
  ValueGetterFunc,
} from "ag-grid-enterprise";
import { Unit } from "@/.prisma-client/enums";
import {
  DATE_COLUMN,
  FORMATTED_NUMERIC_COLUMN,
} from "@/components/grid/column-types";
import { LinkAnchor } from "@/components/navigation/link-anchor";
import {
  getCurrencyDecimals,
  getUnitDisplayDecimals,
} from "@/shared/units/unit-format";
import {
  getUniqueMultiValueFilterLabels,
  multiValueSetFilterColumn,
} from "@/components/grid/multi-value-set-filter";
import { isReferenceCurrencyUnit } from "@/shared/units/reference-currency-display";
import type { LedgerRow } from "./page-types";
import { useLedgerActionsColumn, type LedgerRowActions } from "./actions-cell";
import { getUnitFilterValue } from "@/components/grid/unit-filter-value";
import { buildCounterpartyLedgerSearch } from "./counterparty-ledger-search";

export function getLedgerCounterpartyAccountFilterValues(
  accounts: Array<{ name: string }> | null | undefined,
): string[] {
  return getUniqueMultiValueFilterLabels(accounts, (account) => account.name);
}

const counterpartyFilterValueGetter: ValueGetterFunc<LedgerRow, string[]> = ({
  data,
}) => getLedgerCounterpartyAccountFilterValues(data?.counterpartyAccounts);

const unitFilterValueGetter: ValueGetterFunc<LedgerRow, string> = ({ data }) =>
  getUnitFilterValue(data);

export function getLedgerUnitIdentifierDisplayValue(args: {
  data: LedgerRow | undefined;
  referenceCurrency: string | null;
}): string | null {
  const { data, referenceCurrency } = args;
  if (!data) return null;
  if (
    isReferenceCurrencyUnit({
      unit: data.unit,
      currency: data.currency,
      referenceCurrency,
    })
  ) {
    return null;
  }

  switch (data.unit) {
    case Unit.CURRENCY:
      return data.currency;
    case Unit.CRYPTOCURRENCY:
      return data.cryptocurrency;
    case Unit.SECURITY:
      return data.symbol;
    default:
      return null;
  }
}

export function getLedgerBookingAmountDisplayValue(args: {
  data: LedgerRow | undefined;
  hideReferenceCurrencyAmount: boolean;
  referenceCurrency: string | null;
  value: number | null | undefined;
}): number | null {
  const { data, hideReferenceCurrencyAmount, referenceCurrency, value } = args;
  if (!data || value == null) return null;
  if (
    hideReferenceCurrencyAmount &&
    isReferenceCurrencyUnit({
      unit: data.unit,
      currency: data.currency,
      referenceCurrency,
    })
  ) {
    return null;
  }
  return value;
}

export function useLedgerColumnDefs(
  args: LedgerRowActions & {
    accountBookId: string;
    hasPeriodFilter: boolean;
    selectedPeriodValue?: string;
    referenceCurrency: string | null;
    isEquity: boolean;
    isOpeningBalances: boolean;
    isIncome: boolean;
    isExpense: boolean;
  },
): ColDef<LedgerRow>[] {
  const {
    accountBookId,
    hasPeriodFilter,
    selectedPeriodValue,
    referenceCurrency,
    isEquity,
    isOpeningBalances,
    isIncome,
    isExpense,
  } = args;

  const actionsColumn = useLedgerActionsColumn(args);
  const { t } = useTranslation("transactions");
  const ledgerNavigationState = useLedgerNavigationState();

  return useMemo<ColDef<LedgerRow>[]>(() => {
    const referenceCurrencyDisplayDecimals =
      getCurrencyDecimals(referenceCurrency);

    return [
      {
        field: "date",
        headerName: t("date"),
        initialWidth: 130,
        type: DATE_COLUMN,
        cellDataType: "dateString",
      },
      {
        field: "counterpartyAccounts",
        headerName: t("accountColumn"),
        initialWidth: 240,
        ...multiValueSetFilterColumn,
        filterValueGetter: counterpartyFilterValueGetter,
        cellRenderer: ({
          value,
          data,
        }: ICellRendererParams<
          LedgerRow,
          LedgerRow["counterpartyAccounts"]
        >) => {
          if (!value || !data) return null;
          return value.map((account, index) => (
            <span key={account.id}>
              {index > 0 && ", "}
              <LinkAnchor
                to="/$accountBookId/$accountId"
                state={ledgerNavigationState}
                params={{ accountBookId, accountId: account.id }}
                search={buildCounterpartyLedgerSearch({
                  transactionId: data.transactionId,
                  selectedPeriodValue,
                })}
                size="sm"
              >
                {account.name}
              </LinkAnchor>
            </span>
          ));
        },
      },
      {
        field: "description",
        headerName: t("description"),
        minWidth: 260,
        initialFlex: 1,
        filter: "agTextColumnFilter",
      },
      ...(isEquity
        ? [
            {
              colId: "unitIdentifier",
              headerName: t("unitSymbol"),
              initialWidth: 130,
              filter: "agSetColumnFilter",
              filterValueGetter: unitFilterValueGetter,
              valueGetter: ({ data }: { data?: LedgerRow }) => {
                return getLedgerUnitIdentifierDisplayValue({
                  data,
                  referenceCurrency,
                });
              },
            },
          ]
        : []),
      ...(isIncome
        ? []
        : [
            {
              field: "debit" as const,
              headerName: t("debit"),
              initialWidth: 130,
              type: FORMATTED_NUMERIC_COLUMN,
              filter: "agNumberColumnFilter",
              valueGetter: ({ data }: { data?: LedgerRow }) =>
                getLedgerBookingAmountDisplayValue({
                  data,
                  hideReferenceCurrencyAmount: isEquity && !isOpeningBalances,
                  referenceCurrency,
                  value: data?.debit,
                }),
            },
          ]),
      ...(isExpense
        ? []
        : [
            {
              field: "credit" as const,
              headerName: t("credit"),
              initialWidth: 130,
              type: FORMATTED_NUMERIC_COLUMN,
              filter: "agNumberColumnFilter",
              valueGetter: ({ data }: { data?: LedgerRow }) =>
                getLedgerBookingAmountDisplayValue({
                  data,
                  hideReferenceCurrencyAmount: isEquity && !isOpeningBalances,
                  referenceCurrency,
                  value: data?.credit,
                }),
            },
          ]),
      ...(isEquity && !isOpeningBalances && !isIncome
        ? [
            {
              field: "referenceDebit" as const,
              headerName: referenceCurrency
                ? t("debitCurrency", { currency: referenceCurrency })
                : t("debitRef"),
              initialWidth: 150,
              type: FORMATTED_NUMERIC_COLUMN,
              context: {
                formattedNumeric: {
                  getDisplayDecimals: () => referenceCurrencyDisplayDecimals,
                },
              },
              filter: "agNumberColumnFilter",
            },
          ]
        : []),
      ...(isEquity && !isOpeningBalances && !isExpense
        ? [
            {
              field: "referenceCredit" as const,
              headerName: referenceCurrency
                ? t("creditCurrency", { currency: referenceCurrency })
                : t("creditRef"),
              initialWidth: 150,
              type: FORMATTED_NUMERIC_COLUMN,
              context: {
                formattedNumeric: {
                  getDisplayDecimals: () => referenceCurrencyDisplayDecimals,
                },
              },
              filter: "agNumberColumnFilter",
            },
          ]
        : []),
      ...(isEquity && !hasPeriodFilter
        ? []
        : [
            {
              field: "balance" as const,
              headerName:
                isEquity && hasPeriodFilter && referenceCurrency
                  ? t("balanceCurrency", { currency: referenceCurrency })
                  : t("balance"),
              initialWidth: 150,
              type: FORMATTED_NUMERIC_COLUMN,
              context: {
                formattedNumeric: {
                  getDisplayDecimals: ({
                    data,
                  }: {
                    data: LedgerRow | undefined;
                  }) =>
                    isEquity && hasPeriodFilter
                      ? referenceCurrencyDisplayDecimals
                      : getUnitDisplayDecimals({
                          unit: data?.unit ?? null,
                          currency: data?.currency,
                          cryptocurrency: data?.cryptocurrency,
                        }),
                },
              },
              filter: "agNumberColumnFilter",
            },
          ]),
      actionsColumn,
    ];
  }, [
    t,
    ledgerNavigationState,
    actionsColumn,
    accountBookId,
    hasPeriodFilter,
    selectedPeriodValue,
    referenceCurrency,
    isEquity,
    isOpeningBalances,
    isIncome,
    isExpense,
  ]);
}
