import type { TFunction } from "i18next";
import { ActionIcon, Group, Tooltip } from "@mantine/core";
import { EventSideBadge } from "./event-side-badge";
import { IconTable } from "@tabler/icons-react";
import type { GainLossReconciliationOpenLot } from "@/shared/reporting/gain-loss-reconciliation";
import type { ColDef, ICellRendererParams } from "ag-grid-enterprise";
import {
  DATE_COLUMN,
  FORMATTED_NUMERIC_COLUMN,
} from "@/components/grid/column-types";
import {
  formatDateLabel,
  formatDescription,
  getGridUserLocale,
  getLedgerActionTooltipLabel,
  toEventSide,
} from "./formatters";
import type {
  DiagnosticRow,
  RealizedEventLotMatchRow,
  RealizedEventRow,
} from "./types";

const numericColumn = {
  type: FORMATTED_NUMERIC_COLUMN,
  wrapHeaderText: true,
  autoHeaderHeight: true,
};

export function buildRealizedColumns(
  args: {
    isVirtualTarget: boolean;
    quantityDisplayDecimals: number;
    referenceCurrencyDisplayDecimals: number;
    unitPriceDisplayDecimals: number;
    onOpenEventTransaction: (transactionId: string) => void;
  },
  t: TFunction<string>,
): ColDef<RealizedEventRow>[] {
  return [
    {
      headerName: t("reports:side"),
      colId: "side",
      initialWidth: 150,
      cellRenderer: ({ data }: ICellRendererParams<RealizedEventRow>) => {
        if (!data) {
          return "—";
        }
        return <EventSideBadge side={toEventSide(data)} />;
      },
    },
    {
      headerName: t("reports:date"),
      field: "date",
      initialWidth: 140,
      type: DATE_COLUMN,
      valueFormatter: ({ context, value }) =>
        formatDateLabel(value, getGridUserLocale(context)),
    },
    {
      headerName: t("reports:transaction"),
      field: "transactionDescription",
      minWidth: 220,
      initialFlex: 1,
      valueFormatter: ({ value }) => formatDescription(value),
    },
    {
      headerName: t("reports:quantity"),
      field: "quantity",
      initialWidth: 140,
      ...numericColumn,
      context: {
        formattedNumeric: {
          getDisplayDecimals: () => args.quantityDisplayDecimals,
        },
      },
    },
    {
      headerName: t("reports:effectiveAmount"),
      field: "effectiveReferenceAmount",
      initialWidth: 180,
      ...numericColumn,
      context: {
        formattedNumeric: {
          getDisplayDecimals: () => args.referenceCurrencyDisplayDecimals,
        },
      },
    },
    {
      headerName: t("reports:executionPriceShort"),
      field: "executionUnitPriceInReference",
      initialWidth: 150,
      ...numericColumn,
      context: {
        formattedNumeric: {
          getDisplayDecimals: () => args.unitPriceDisplayDecimals,
        },
      },
    },
    {
      headerName: t("reports:realisedDelta"),
      field: "realizedGainLossDelta",
      initialWidth: 160,
      ...numericColumn,
      context: {
        formattedNumeric: {
          getDisplayDecimals: () => args.referenceCurrencyDisplayDecimals,
        },
      },
    },
    {
      headerName: t("reports:runningRealised"),
      field: "runningRealizedGainLoss",
      initialWidth: 180,
      ...numericColumn,
      context: {
        formattedNumeric: {
          getDisplayDecimals: () => args.referenceCurrencyDisplayDecimals,
        },
      },
    },
    {
      colId: "actions",
      headerName: "",
      width: 84,
      pinned: "right",
      sortable: false,
      filter: false,
      resizable: false,
      suppressHeaderMenuButton: true,
      cellClass: "actions-cell",
      cellRenderer: ({ data }: ICellRendererParams<RealizedEventRow>) => {
        if (!data) {
          return null;
        }
        const canOpenLedger = !!data.transactionId && !args.isVirtualTarget;
        const tooltipLabel = getLedgerActionTooltipLabel(
          {
            canOpenLedger,
            isVirtualTarget: args.isVirtualTarget,
          },
          t,
        );
        return (
          <Group gap={4} wrap="nowrap" h="100%" align="center">
            <Tooltip label={tooltipLabel}>
              <span style={{ display: "inline-flex" }}>
                <ActionIcon
                  variant="subtle"
                  size="sm"
                  disabled={!canOpenLedger}
                  aria-label={tooltipLabel}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (!canOpenLedger || !data.transactionId) {
                      return;
                    }
                    args.onOpenEventTransaction(data.transactionId);
                  }}
                  onDoubleClick={(event) => {
                    event.stopPropagation();
                  }}
                >
                  <IconTable size={16} />
                </ActionIcon>
              </span>
            </Tooltip>
          </Group>
        );
      },
    },
  ];
}

export function buildRealizedLotMatchColumns(
  args: {
    quantityDisplayDecimals: number;
    referenceCurrencyDisplayDecimals: number;
    unitPriceDisplayDecimals: number;
  },
  t: TFunction<string>,
): ColDef<RealizedEventLotMatchRow>[] {
  return [
    {
      headerName: t("reports:acquired"),
      field: "acquisitionDate",
      initialWidth: 140,
      type: DATE_COLUMN,
      valueFormatter: ({ context, value }) =>
        formatDateLabel(value, getGridUserLocale(context)),
    },
    {
      headerName: t("reports:matchedQuantity"),
      field: "matchedQuantity",
      initialWidth: 140,
      ...numericColumn,
      context: {
        formattedNumeric: {
          getDisplayDecimals: () => args.quantityDisplayDecimals,
        },
      },
    },
    {
      headerName: t("reports:lotCost"),
      field: "lotUnitCostInReference",
      initialWidth: 160,
      ...numericColumn,
      context: {
        formattedNumeric: {
          getDisplayDecimals: () => args.unitPriceDisplayDecimals,
        },
      },
    },
    {
      headerName: t("reports:executionPrice"),
      field: "executionUnitPriceInReference",
      initialWidth: 160,
      ...numericColumn,
      context: {
        formattedNumeric: {
          getDisplayDecimals: () => args.unitPriceDisplayDecimals,
        },
      },
    },
    {
      headerName: t("reports:lotDelta"),
      field: "realizedGainLossDelta",
      initialWidth: 140,
      ...numericColumn,
      context: {
        formattedNumeric: {
          getDisplayDecimals: () => args.referenceCurrencyDisplayDecimals,
        },
      },
    },
    {
      headerName: t("reports:runningEvent"),
      field: "runningEventRealizedGainLoss",
      initialWidth: 190,
      ...numericColumn,
      context: {
        formattedNumeric: {
          getDisplayDecimals: () => args.referenceCurrencyDisplayDecimals,
        },
      },
    },
  ];
}

export function buildOpenLotColumns<Valuation extends number | null = number>(
  args: {
    quantityDisplayDecimals: number;
    referenceCurrencyDisplayDecimals: number;
    unitPriceDisplayDecimals: number;
  },
  t: TFunction<string>,
): ColDef<GainLossReconciliationOpenLot<number, Valuation>>[] {
  return [
    {
      headerName: t("reports:acquired"),
      field: "acquisitionDate",
      initialWidth: 140,
      type: DATE_COLUMN,
      valueFormatter: ({ context, value }) =>
        formatDateLabel(value, getGridUserLocale(context)),
    },
    {
      headerName: t("reports:quantity"),
      field: "quantity",
      initialWidth: 140,
      ...numericColumn,
      context: {
        formattedNumeric: {
          getDisplayDecimals: () => args.quantityDisplayDecimals,
        },
      },
    },
    {
      headerName: t("reports:unitCost"),
      field: "unitCostInReference",
      initialWidth: 150,
      ...numericColumn,
      context: {
        formattedNumeric: {
          getDisplayDecimals: () => args.unitPriceDisplayDecimals,
        },
      },
    },
    {
      headerName: t("reports:periodEndRate"),
      field: "periodEndRate",
      initialWidth: 160,
      ...numericColumn,
      context: {
        formattedNumeric: {
          getDisplayDecimals: () => args.unitPriceDisplayDecimals,
        },
      },
    },
    {
      headerName: t("reports:unrealised"),
      field: "unrealizedGainLoss",
      initialWidth: 160,
      ...numericColumn,
      context: {
        formattedNumeric: {
          getDisplayDecimals: () => args.referenceCurrencyDisplayDecimals,
        },
      },
    },
    {
      headerName: t("reports:runningUnrealised"),
      field: "runningUnrealizedGainLoss",
      initialWidth: 190,
      ...numericColumn,
      context: {
        formattedNumeric: {
          getDisplayDecimals: () => args.referenceCurrencyDisplayDecimals,
        },
      },
    },
  ];
}

export function diagnosticColumns(
  t: TFunction<string>,
): ColDef<DiagnosticRow>[] {
  const reasons = {
    missingInitialRate: [
      t("reports:initialRate"),
      t("reports:missingInitialRate"),
    ],
    missingConversion: [
      t("reports:conversion"),
      t("reports:missingConversion"),
    ],
    invalidExecutionPrice: [
      t("reports:executionPrice"),
      t("reports:invalidExecutionPrice"),
    ],
    missingPeriodEndRate: [
      t("reports:periodEndRate"),
      t("reports:missingPeriodEndRate"),
    ],
  };
  return [
    {
      headerName: t("reports:date"),
      field: "date",
      initialWidth: 140,
      type: DATE_COLUMN,
      valueFormatter: ({ context, value }) =>
        formatDateLabel(value, getGridUserLocale(context)),
    },
    {
      headerName: t("reports:reason"),
      field: "reason",
      valueGetter: ({ data }) => data && reasons[data.reason][0],
      initialWidth: 180,
    },
    {
      headerName: t("reports:message"),
      colId: "message",
      valueGetter: ({ data }) => data && reasons[data.reason][1],
      initialFlex: 1,
    },
    {
      headerName: t("reports:booking"),
      field: "bookingDescription",
      minWidth: 220,
      valueFormatter: ({ value }) => formatDescription(value),
    },
    {
      headerName: t("reports:transaction"),
      field: "transactionDescription",
      minWidth: 220,
      valueFormatter: ({ value }) => formatDescription(value),
    },
  ];
}
