import { useTranslation } from "react-i18next";
import { useLayoutEffect, useMemo, useRef } from "react";
import type { ColDef, ICellRendererParams } from "ag-grid-enterprise";
import { ActionIcon, Group, Tooltip } from "@mantine/core";
import {
  IconCopy,
  IconPencil,
  IconSquareArrowRight,
  IconTrash,
} from "@tabler/icons-react";
import {
  RowActionsMenu,
  rowActionsColumnProps,
} from "@/components/grid/row-actions-menu";
import type { LedgerRow } from "./page-types";
import type { RebookingState } from "./transaction-dialog.types";

export type LedgerRowActions = {
  onEditClick: (transactionId: string) => void;
  onRebookClick: (args: RebookingState) => void;
  onCopyClick: (transactionId: string) => void;
  onDeleteClick: (transactionId: string, description: string) => void;
};

export type LedgerActionsCellProps = LedgerRowActions & { row: LedgerRow };

export function useLedgerActionsColumn(actions: LedgerRowActions) {
  // Existing cells should invoke the latest committed workflow without
  // rebuilding the columns when selection or a dialog changes.
  const actionsRef = useRef(actions);
  useLayoutEffect(() => {
    actionsRef.current = actions;
  }, [actions]);

  return useMemo<ColDef<LedgerRow>>(() => {
    const handlers: LedgerRowActions = {
      onEditClick: (id) => actionsRef.current.onEditClick(id),
      onCopyClick: (id) => actionsRef.current.onCopyClick(id),
      onRebookClick: (next) => actionsRef.current.onRebookClick(next),
      onDeleteClick: (id, description) =>
        actionsRef.current.onDeleteClick(id, description),
    };
    return {
      colId: "actions",
      ...rowActionsColumnProps,
      width: 88,
      minWidth: 88,
      maxWidth: 88,
      cellRenderer: ({ data }: ICellRendererParams<LedgerRow>) =>
        data ? <LedgerActionsCell row={data} {...handlers} /> : null,
    };
  }, []);
}

export function LedgerActionsCell({
  row,
  onEditClick,
  onCopyClick,
  onRebookClick,
  onDeleteClick,
}: LedgerActionsCellProps) {
  const { t } = useTranslation("transactions");
  if (row.isVirtualCarryOver) return null;
  const disabled = row.isOpeningBalancesTransaction;
  const disabledReason = disabled ? t("mutation:opening") : undefined;
  return (
    <Group gap={4} wrap="nowrap" h="100%" align="center">
      <Tooltip label={disabledReason ?? t("common:edit")}>
        <span style={{ display: "inline-flex" }}>
          <ActionIcon
            variant="subtle"
            size="sm"
            disabled={disabled}
            aria-label={t("common:edit")}
            onClick={() => {
              if (!disabled) onEditClick(row.transactionId);
            }}
          >
            <IconPencil size={16} />
          </ActionIcon>
        </span>
      </Tooltip>
      <RowActionsMenu
        rowLabel={row.description}
        actions={[
          {
            id: "copy",
            label: t("copy"),
            icon: <IconCopy size={16} />,
            disabled,
            disabledReason,
            onClick: () => onCopyClick(row.transactionId),
          },
          {
            id: "rebook",
            label: t("rebook"),
            icon: <IconSquareArrowRight size={16} />,
            disabled,
            disabledReason,
            onClick: () =>
              onRebookClick({
                bookingId: row.id,
                transactionId: row.transactionId,
                bookingValue: row.bookingValue,
                bookingUnit: {
                  unit: row.unit,
                  currency: row.currency,
                  cryptocurrency: row.cryptocurrency,
                  symbol: row.symbol,
                  tradeCurrency: row.tradeCurrency,
                },
              }),
          },
          {
            id: "delete",
            label: t("common:delete"),
            icon: <IconTrash size={16} />,
            color: "red",
            disabled,
            disabledReason,
            separatorBefore: true,
            onClick: () => onDeleteClick(row.transactionId, row.description),
          },
        ]}
      />
    </Group>
  );
}
