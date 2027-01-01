import { amountColumn, AmountTooltipContext } from "../-amount";
import { useDisplay } from "../-display";
import { useTranslation } from "react-i18next";
import { Button, Modal, Stack, Text } from "@mantine/core";
import { useMemo, useReducer, useState } from "react";
import { IconBook2, IconChartLine } from "@tabler/icons-react";
import {
  rowActionsColumnProps,
  RowActionsMenu,
} from "@/components/grid/row-actions-menu";
import { useBreakdownHistory } from "./-history-actions";
import type { ColDef, ICellRendererParams } from "ag-grid-enterprise";
import {
  DataGrid,
  unsortableColumnDefaults,
} from "@/components/grid/data-grid";
import { FORMATTED_NUMERIC_COLUMN } from "@/components/grid/column-types";
import type { PeriodBreakdownChartDatum } from "./-breakdown-chart-options";
import {
  getAllocationOtherAction,
  isAllocationActionKey,
} from "./-allocation-other-actions";

function OtherRowActions({
  row,
  onOpen,
  onHistory,
}: {
  row: PeriodBreakdownChartDatum;
  onOpen: () => void;
  onHistory?: () => void;
}) {
  const { t } = useTranslation("reports");
  const label = getAllocationOtherAction(row, t);
  if (!label) return null;
  if (onHistory) {
    return (
      <RowActionsMenu
        rowLabel={row.label}
        actions={[
          {
            id: "ledger",
            icon: <IconBook2 size={16} />,
            label,
            onClick: onOpen,
          },
          {
            id: "history",
            icon: <IconChartLine size={16} />,
            label: t("reports:showNetWorthHistory"),
            onClick: onHistory,
          },
        ]}
      />
    );
  }
  return (
    <Button
      variant="subtle"
      size="compact-xs"
      aria-label={`${label}: ${row.label}`}
      tabIndex={-1}
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      {label}
    </Button>
  );
}

export function AllocationOtherDialog({
  metric,
  opened,
  currencyFormatter,
  onClose,
  rows,
  subtotal,
  onRowOpen,
}: {
  metric: "assets" | "liabilities";
  opened: boolean;
  currencyFormatter: Intl.NumberFormat;
  onClose: () => void;
  rows: PeriodBreakdownChartDatum[];
  subtotal: PeriodBreakdownChartDatum;
  onRowOpen: (datum: PeriodBreakdownChartDatum) => void;
}) {
  const { t } = useTranslation("reports");

  const display = useDisplay();
  const [afterClose, setAfterClose] = useState<() => void>();
  if (opened && afterClose) setAfterClose(undefined);
  const history = useBreakdownHistory(metric);
  const [tooltipCount, trackTooltip] = useReducer(
    (count: number, delta: number) => count + delta,
    0,
  );
  const columnDefs = useMemo<ColDef<PeriodBreakdownChartDatum>[]>(
    () => [
      {
        field: "label",
        headerName: t("reports:name"),
        initialFlex: 1,
        minWidth: 160,
        wrapText: true,
        autoHeight: true,
        tooltip: ({ data }) => data?.label ?? "",
      },
      {
        field: "amount",
        headerName: t("reports:amount"),
        initialWidth: 160,
        type: FORMATTED_NUMERIC_COLUMN,
        ...amountColumn<PeriodBreakdownChartDatum>(currencyFormatter),
      },
      {
        field: "percentage",
        headerName: t("reports:share"),
        initialWidth: 110,
        type: FORMATTED_NUMERIC_COLUMN,
        valueFormatter: ({ data }) => data?.percentageLabel ?? "",
      },
      {
        ...rowActionsColumnProps,
        colId: "actions",
        headerName: t("reports:actions"),
        // Single-action rows keep their visible text button in this column.
        width: 130,
        maxWidth: 130,
        cellClass: undefined,
        cellClassRules: {
          [rowActionsColumnProps.cellClass]: ({ data }) =>
            !!data && !!history?.resolve(data.id),
        },
        suppressKeyboardEvent: (params) =>
          params.data && history?.resolve(params.data.id)
            ? rowActionsColumnProps.suppressKeyboardEvent(params)
            : isAllocationActionKey(params.event),
        cellRenderer: ({
          data,
          node,
        }: ICellRendererParams<PeriodBreakdownChartDatum>) => {
          if (!data || node.rowPinned) return null;
          const onHistory = history?.resolve(data.id)
            ? () => {
                // Wait until the modal releases its focus trap and scroll lock.
                setAfterClose(() => () => history.show(data.id));
                onClose();
              }
            : undefined;
          return (
            <OtherRowActions
              row={data}
              onOpen={() => onRowOpen(data)}
              onHistory={onHistory}
            />
          );
        },
      },
    ],
    [t, onRowOpen, currencyFormatter, history, onClose],
  );
  const subtotalRows = useMemo(
    () => [{ ...subtotal, label: t("reports:subtotal") }],
    [t, subtotal],
  );
  return (
    <Modal
      opened={opened}
      returnFocus={!afterClose}
      onExitTransitionEnd={afterClose}
      closeOnEscape={tooltipCount === 0}
      onClose={onClose}
      title={[t("reports:otherAllocation"), display?.closing]
        .filter(Boolean)
        .join(" · ")}
      size="xl"
    >
      <AmountTooltipContext value={trackTooltip}>
        <Stack gap="sm">
          <Text size="sm" c="dimmed">
            {t("reports:otherHelp")}
          </Text>
          <DataGrid
            containerStyle={{ height: 360 }}
            rowData={rows}
            columnDefs={columnDefs}
            pinnedBottomRowData={subtotalRows}
            defaultColDef={unsortableColumnDefaults}
            getRowId={({ data }) => data.id}
            onCellKeyDown={(event) => {
              const key = event.event;
              if (
                !("column" in event) ||
                event.column.getColId() !== "actions" ||
                history?.resolve(event.data?.id) ||
                !(key instanceof KeyboardEvent) ||
                !isAllocationActionKey(key)
              )
                return;
              key.preventDefault();
              if (
                !key.repeat &&
                !key.isComposing &&
                event.data &&
                !event.node.rowPinned &&
                getAllocationOtherAction(event.data, t)
              ) {
                onRowOpen(event.data);
              }
            }}
            onCellDoubleClicked={({ data, node, column }) => {
              if (column.getColId() === "actions" && history?.resolve(data?.id))
                return;
              if (data && !node.rowPinned && getAllocationOtherAction(data, t))
                onRowOpen(data);
            }}
          />
          <Button variant="default" onClick={onClose}>
            {t("reports:close")}
          </Button>
        </Stack>
      </AmountTooltipContext>
    </Modal>
  );
}
