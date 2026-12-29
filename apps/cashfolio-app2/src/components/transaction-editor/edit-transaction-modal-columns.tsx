import {
  isPositiveBookingAmount,
  sumBookingAmounts,
} from "@/shared/transactions/booking-amount";
import type { TFunction } from "i18next";
import type { CellClassParams, ColDef, IAggFunc } from "ag-grid-enterprise";
import type { CustomCellRendererProps } from "ag-grid-react";
import {
  ActionIcon,
  Badge,
  Box,
  Group,
  Text,
  ThemeIcon,
  Tooltip,
} from "@mantine/core";
import { IconTrash, IconX } from "@tabler/icons-react";
import { Unit } from "../../.prisma-client/enums";
import type { AccountBookUnitUsage } from "../../shared/accounts/account-book-unit-usage";
import {
  getUnitIdentifier,
  isExpenseAccount,
  isIncomeAccount,
  isOpeningBalancesAccount,
} from "../../shared/accounts/account-utils";
import { isSameLocalDay } from "../../shared/date";
import {
  DATE_COLUMN,
  FORMATTED_NUMERIC_COLUMN,
  ACCOUNT_TREE_SELECT_COLUMN,
  SELECT_COLUMN,
  TEXT_COLUMN,
} from "../grid/column-types";
import type { AccountOption } from "@/shared/accounts/account-options";
import type { BookingValues } from "./edit-transaction-modal-types";
import {
  localizedUnitGroups,
  buildCryptocurrencySelectData,
  buildCurrencySelectData,
} from "../controls/unit-select-options";

export function isEditableCell(params: CellClassParams) {
  const { colDef, node } = params;
  if (node.rowPinned || !params.data) return false;

  if (typeof colDef.editable === "function") {
    return colDef.editable(params as never);
  }

  if (typeof colDef.editable === "boolean") {
    return colDef.editable;
  }

  return true;
}

function getValidFooterUnitIdentifier(booking: BookingValues): string | null {
  if (!booking.unit) return null;

  if (booking.unit === Unit.CURRENCY && !booking.currency) return null;
  if (booking.unit === Unit.CRYPTOCURRENCY && !booking.cryptocurrency) {
    return null;
  }
  if (booking.unit === Unit.SECURITY && !booking.symbol) return null;

  return getUnitIdentifier({
    unit: booking.unit,
    currency: booking.currency,
    cryptocurrency: booking.cryptocurrency,
    symbol: booking.symbol,
  });
}

function hasFooterAmount(booking: BookingValues): boolean {
  return booking.debit != null || booking.credit != null;
}

export function hasMixedUnits(args: { bookings: BookingValues[] }): boolean {
  let firstUnitIdentifier: string | null = null;

  for (const booking of args.bookings) {
    if (!hasFooterAmount(booking)) continue;

    const unitIdentifier = getValidFooterUnitIdentifier(booking);
    if (!unitIdentifier) return true;

    if (firstUnitIdentifier == null) {
      firstUnitIdentifier = unitIdentifier;
      continue;
    }

    if (firstUnitIdentifier !== unitIdentifier) {
      return true;
    }
  }

  return false;
}

function hasMixedUnitsFromContext(
  context: CustomCellRendererProps["context"],
): boolean {
  const bookings = context?.form?.values?.bookings;
  if (!Array.isArray(bookings)) return false;

  return hasMixedUnits({ bookings });
}

function createMixedUnitTransactionFooterCellRendererSelector(
  t: TFunction<"transactions">,
) {
  return ({ context, node }: CustomCellRendererProps) => {
    if (!node.rowPinned) return undefined;

    return hasMixedUnitsFromContext(context)
      ? {
          component: () => t("multipleUnits"),
        }
      : undefined;
  };
}

type ColumnOptions = {
  t: TFunction<"transactions">;
  accounts: AccountOption[];
  isSubmitting: boolean;
  accountBookStartDate: Date;
  unitUsage?: AccountBookUnitUsage;
};

export function createEditTransactionColumnDefs(args: ColumnOptions): ColDef[] {
  const { t, accounts, isSubmitting, accountBookStartDate } = args;

  return [
    {
      editable: false,
      width: 0,
      colSpan: (params) => (params.data ? 1 : 8),
      cellRendererSelector: (params) => {
        if (!params.data) {
          return {
            component: ({ context }: CustomCellRendererProps) => {
              if (!context.status) return null;
              return (
                <Group align="center" h="100%" gap="xs">
                  <ThemeIcon variant="light" size="sm" color="red">
                    <IconX size={14} />
                  </ThemeIcon>
                  <Box>{context.status}</Box>
                </Group>
              );
            },
          };
        }

        return undefined;
      },
    },
    {
      colId: "drag",
      headerName: "",
      editable: false,
      width: 40,
      rowDrag: ({ data, node }) =>
        !isSubmitting && !node.rowPinned && Boolean(data),
    },
    {
      field: "date",
      headerName: t("date"),
      type: DATE_COLUMN,
      cellDataType: "dateString",
      width: 118,
      editable: ({ data }) => {
        if (!data?.account) return true;
        const account = accounts.find((item) => item.value === data.account);
        return !isOpeningBalancesAccount(account);
      },
      cellStyle: ({ value, context }: CellClassParams) => {
        const isStartDate = isSameLocalDay(
          value as Date,
          context.startDate as Date,
        );
        return isStartDate
          ? { color: "var(--mantine-color-dimmed)", fontWeight: 400 }
          : { color: "var(--mantine-color-yellow-text)", fontWeight: 600 };
      },
      cellEditorParams: ({
        context,
      }: {
        context: { accountBookStartDate?: Date };
      }) => ({
        startDate: context.accountBookStartDate ?? accountBookStartDate,
      }),
    },
    {
      field: "account",
      headerName: t("account"),
      type: ACCOUNT_TREE_SELECT_COLUMN,
      cellRenderer: ({ value, valueFormatted }: CustomCellRendererProps) =>
        accounts.find((account) => account.value === value)?.archived ? (
          <Group gap="xs" wrap="nowrap" h="100%">
            <Text inherit truncate>
              {valueFormatted}
            </Text>
            <Badge size="xs" color="gray" variant="light">
              {t("common:archived")}
            </Badge>
          </Group>
        ) : (
          valueFormatted
        ),
      context: {
        options: accounts,
        unavailable: (name: string) => t("common:unavailable", { name }),
      },
      minWidth: 150,
      flex: 1,
      editable: ({ data, context }) => data?.key !== context.lockedBookingKey,
      cellStyle: ({ context, node }: CellClassParams) =>
        context.form.errors[`bookings.${node.rowIndex}.account`]
          ? { borderColor: "var(--mantine-color-error)" }
          : { borderColor: "transparent" },
    },
    {
      field: "description",
      headerName: t("description"),
      type: TEXT_COLUMN,
      width: 150,
    },
    ...unitColumns(args),
    ...amountColumns(t, accounts),
    {
      editable: false,
      width: 60,
      cellClass: "actions-cell",
      cellRenderer: ({ data, context }: CustomCellRendererProps) => {
        if (!data) return;
        const deleteDisabledReason =
          data.key === context.lockedBookingKey
            ? t("locked")
            : context.deleteDisabled
              ? t("minimum")
              : null;
        return (
          <Tooltip label={deleteDisabledReason ?? t("delete")}>
            <ActionIcon
              mt={4}
              color="red"
              size="md"
              variant="subtle"
              disabled={isSubmitting || !!deleteDisabledReason}
              onClick={() => {
                if (context.onDelete) {
                  context.onDelete(data.key);
                }
              }}
              aria-label={t("delete")}
            >
              <IconTrash size={16} />
            </ActionIcon>
          </Tooltip>
        );
      },
    },
  ];
}

function unitColumns({ t, accounts, unitUsage }: ColumnOptions): ColDef[] {
  const canEditUnit = (data?: BookingValues) =>
    !data?.account ||
    !accounts.find((account) => account.value === data.account)?.unit;

  return [
    {
      field: "unit",
      headerName: t("unit"),
      type: SELECT_COLUMN,
      editable: ({ data }) => canEditUnit(data),
      width: 120,
      context: {
        options: [
          { label: t("currency"), value: Unit.CURRENCY },
          { label: t("crypto"), value: Unit.CRYPTOCURRENCY },
          { label: t("security"), value: Unit.SECURITY },
        ],
      },
    },
    {
      colId: "ccy",
      headerName: t("ccy"),
      type: SELECT_COLUMN,
      editable: ({ data }) => canEditUnit(data),
      width: 90,
      valueFormatter: ({ value }: { value: unknown }) =>
        (value as string) ?? "",
      valueGetter: ({ data }: { data?: BookingValues }) => {
        if (!data) return null;
        switch (data.unit) {
          case Unit.CURRENCY:
            return data.currency ?? null;
          case Unit.CRYPTOCURRENCY:
            return data.cryptocurrency ?? null;
          case Unit.SECURITY:
            return data.tradeCurrency ?? null;
          default:
            return null;
        }
      },
      cellEditorParams: ({ data }: { data?: BookingValues }) => ({
        options: localizedUnitGroups(
          data?.unit === Unit.CRYPTOCURRENCY
            ? buildCryptocurrencySelectData({
                unitUsage,
                selectedCryptocurrencies: [data?.cryptocurrency],
                compactLabels: true,
              })
            : buildCurrencySelectData({
                unitUsage,
                selectedCurrencies: [data?.currency, data?.tradeCurrency],
                compactLabels: true,
              }),
          t,
        ),
      }),
      valueSetter: ({
        data,
        newValue,
      }: {
        data: BookingValues;
        newValue: string | null;
      }) => {
        switch (data.unit) {
          case Unit.CURRENCY:
            data.currency = newValue ?? undefined;
            break;
          case Unit.CRYPTOCURRENCY:
            data.cryptocurrency = newValue ?? undefined;
            break;
          case Unit.SECURITY:
            data.tradeCurrency = newValue ?? undefined;
            break;
        }
        return true;
      },
    },
    {
      field: "symbol",
      headerName: t("symbol"),
      type: TEXT_COLUMN,
      editable: ({ data }) => data?.unit === Unit.SECURITY && canEditUnit(data),
      width: 90,
    },
  ];
}

// AG Grid recreates rows when the aggregation function changes identity,
// which can discard an active cell edit when the form becomes dirty.
const bookingTotal: IAggFunc = ({ values }) =>
  sumBookingAmounts(values.filter(isPositiveBookingAmount)).toFixed();

function amountColumns(
  t: TFunction<"transactions">,
  accounts: AccountOption[],
): ColDef[] {
  return [
    {
      field: "debit",
      headerName: t("debit"),
      type: FORMATTED_NUMERIC_COLUMN,
      context: { formattedNumeric: { formattedNumericMode: "entry" } },
      cellDataType: false,
      aggFunc: bookingTotal,
      width: 105,
      suppressMovable: true,
      colSpan: ({ context, node }) =>
        node?.rowPinned && hasMixedUnitsFromContext(context) ? 2 : 1,
      cellRendererSelector:
        createMixedUnitTransactionFooterCellRendererSelector(t),
      editable: ({ data }) => {
        if (!data?.account) return true;
        const acct = accounts.find((a) => a.value === data.account);
        return !isIncomeAccount(acct);
      },
      cellStyle: ({ context, node }: CellClassParams) =>
        context.form.errors[`bookings.${node.rowIndex}.debit`]
          ? { borderColor: "var(--mantine-color-error)" }
          : { borderColor: "transparent" },
    },
    {
      field: "credit",
      headerName: t("credit"),
      type: FORMATTED_NUMERIC_COLUMN,
      context: { formattedNumeric: { formattedNumericMode: "entry" } },
      cellDataType: false,
      aggFunc: bookingTotal,
      width: 105,
      suppressMovable: true,
      editable: ({ data }) => {
        if (!data?.account) return true;
        const acct = accounts.find((a) => a.value === data.account);
        return !isExpenseAccount(acct);
      },
      tooltip: ({ context, node }) =>
        context.form.errors[`bookings.${node?.rowIndex}.credit`],
      cellStyle: ({ context, node }) =>
        context.form.errors[`bookings.${node?.rowIndex}.credit`]
          ? { borderColor: "var(--mantine-color-error)" }
          : { borderColor: "transparent" },
    },
  ];
}
