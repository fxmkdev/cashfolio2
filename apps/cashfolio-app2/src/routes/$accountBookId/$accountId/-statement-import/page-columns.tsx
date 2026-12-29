import { useTranslation } from "react-i18next";
import type { ColDef, ICellRendererParams } from "ag-grid-enterprise";
import { ActionIcon, Badge, Group, Tooltip } from "@mantine/core";
import { IconPencil } from "@tabler/icons-react";
import { useMemo } from "react";
import {
  ACCOUNT_TREE_SELECT_COLUMN,
  DATE_COLUMN,
  FORMATTED_NUMERIC_COLUMN,
  TEXT_COLUMN,
} from "@/components/grid/column-types";
import type { AccountOption } from "@/shared/accounts/account-options";
import { getUnitDisplayDecimals } from "@/shared/units/unit-format";
import type { LedgerAccount } from "../-ledger/page-types";
import type { StatementImportDraftStatus } from "./index";
import { hasStatementImportSingleCounterBooking } from "./index";
import {
  isStatementImportReviewDraftRow,
  type StatementImportGridRow,
} from "./page-controller";

export function useStatementImportColumnDefs(args: {
  account: LedgerAccount;
  counterAccountOptions: AccountOption[];
  isSubmitting: boolean;
  statuses: Map<string, StatementImportDraftStatus>;
  onEditDraft: (draftId: string) => void;
}): ColDef<StatementImportGridRow>[] {
  const {
    account,
    counterAccountOptions,
    isSubmitting,
    onEditDraft,
    statuses,
  } = args;

  const { t } = useTranslation("statement");
  return useMemo(
    () => [
      {
        colId: "status",
        headerName: t("common:status"),
        initialWidth: 235,
        pinned: "left",
        cellRenderer: ({
          data,
        }: ICellRendererParams<StatementImportGridRow>) => {
          if (data?.rowType === "existingBooking") {
            return (
              <Tooltip label={t("existingHint")}>
                <Badge color="gray" variant="light">
                  {t("existing")}
                </Badge>
              </Tooltip>
            );
          }
          if (!isStatementImportReviewDraftRow(data)) return null;
          const status = statuses.get(data.id);
          if (!status) return null;
          return (
            <Tooltip label={status.message ?? status.label}>
              <Badge color={status.color} variant="light">
                {status.label}
              </Badge>
            </Tooltip>
          );
        },
      },
      {
        field: "date",
        headerName: t("transactions:date"),
        initialWidth: 130,
        pinned: "left",
        type: DATE_COLUMN,
        cellDataType: "dateString",
      },
      {
        field: "amount",
        headerName: t("amount"),
        initialWidth: 130,
        pinned: "left",
        type: FORMATTED_NUMERIC_COLUMN,
        cellDataType: false,
        context: { formattedNumeric: { preservePrecision: true } },
      },
      {
        field: "description",
        headerName: t("transactions:description"),
        valueGetter: ({ data }) =>
          data?.rowType === "balanceCarriedForward"
            ? t("carried")
            : data?.description,
        minWidth: 190,
        initialFlex: 1,
        editable: ({ data }) =>
          !isSubmitting &&
          isStatementImportReviewDraftRow(data) &&
          !data.ignored,
        type: TEXT_COLUMN,
      },
      {
        field: "counterAccountId",
        headerName: t("transactions:account"),
        initialWidth: 215,
        editable: ({ data }) =>
          !isSubmitting &&
          isStatementImportReviewDraftRow(data) &&
          !data.ignored &&
          hasStatementImportSingleCounterBooking(data),
        cellRenderer: ({
          data,
          value,
        }: ICellRendererParams<StatementImportGridRow>) => {
          if (!isStatementImportReviewDraftRow(data)) return null;
          if (!hasStatementImportSingleCounterBooking(data)) {
            return (
              <Badge color="gray" variant="light">
                {t("multiple")}
              </Badge>
            );
          }

          return (
            counterAccountOptions.find((option) => option.value === value)
              ?.label ?? ""
          );
        },
        type: ACCOUNT_TREE_SELECT_COLUMN,
        context: {
          options: counterAccountOptions,
        },
      },
      {
        field: "originalCurrency",
        headerName: t("originalCurrency"),
        filter: "agSetColumnFilter",
        initialWidth: 165,
      },
      {
        field: "originalAmount",
        headerName: t("originalAmount"),
        initialWidth: 145,
        type: FORMATTED_NUMERIC_COLUMN,
        cellDataType: false,
        context: { formattedNumeric: { preservePrecision: true } },
      },
      {
        field: "balance",
        headerName: t("balance"),
        initialWidth: 155,
        pinned: "right",
        type: FORMATTED_NUMERIC_COLUMN,
        cellDataType: false,
        context: {
          formattedNumeric: {
            preservePrecision: true,
            getDisplayDecimals: () =>
              getUnitDisplayDecimals({
                unit: account.unit,
                currency: account.currency,
                cryptocurrency: account.cryptocurrency,
              }),
          },
        },
      },
      {
        colId: "actions",
        headerName: "",
        width: 55,
        pinned: "right",
        sortable: false,
        filter: false,
        resizable: false,
        suppressHeaderMenuButton: true,
        cellClass: "actions-cell",
        cellRenderer: ({
          data,
        }: ICellRendererParams<StatementImportGridRow>) => {
          if (!isStatementImportReviewDraftRow(data)) return null;
          const editDisabled = isSubmitting || data.ignored;
          return (
            <Group gap={4} wrap="nowrap" h="100%" align="center">
              <Tooltip
                label={data.ignored ? t("ignoredEdit") : t("common:edit")}
              >
                <ActionIcon
                  variant="subtle"
                  size="sm"
                  disabled={editDisabled}
                  onClick={() => onEditDraft(data.id)}
                  aria-label={t("edit")}
                >
                  <IconPencil size={16} />
                </ActionIcon>
              </Tooltip>
            </Group>
          );
        },
      },
    ],
    [account, counterAccountOptions, isSubmitting, onEditDraft, statuses, t],
  );
}
