import { amountColumn, AmountTooltipContext } from "../-amount";
import { useDisplay } from "../-display";
import { useTranslation } from "react-i18next";
import { Button, Modal, Stack, Text } from "@mantine/core";
import { useMemo, useReducer } from "react";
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

export function AllocationOtherDialog({
  opened,
  currencyFormatter,
  onClose,
  rows,
  subtotal,
  onRowOpen,
}: {
  opened: boolean;
  currencyFormatter: Intl.NumberFormat;
  onClose: () => void;
  rows: PeriodBreakdownChartDatum[];
  subtotal: PeriodBreakdownChartDatum;
  onRowOpen: (datum: PeriodBreakdownChartDatum) => void;
}) {
  const { t } = useTranslation("reports");

  const display = useDisplay();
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
        colId: "actions",
        headerName: t("reports:actions"),
        initialWidth: 130,
        suppressKeyboardEvent: ({ event }) => isAllocationActionKey(event),
        cellRenderer: ({
          data,
          node,
        }: ICellRendererParams<PeriodBreakdownChartDatum>) => {
          if (!data || node.rowPinned) return null;
          const label = getAllocationOtherAction(data, t);
          if (!label) return null;
          return (
            <Button
              variant="subtle"
              size="compact-xs"
              aria-label={`${label}: ${data.label}`}
              tabIndex={-1}
              onClick={(event) => {
                event.stopPropagation();
                onRowOpen(data);
              }}
              onDoubleClick={(event) => event.stopPropagation()}
            >
              {label}
            </Button>
          );
        },
      },
    ],
    [t, onRowOpen, currencyFormatter],
  );
  const subtotalRows = useMemo(
    () => [{ ...subtotal, label: t("reports:subtotal") }],
    [t, subtotal],
  );
  return (
    <Modal
      opened={opened}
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
            onRowDoubleClicked={({ data, node }) => {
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
