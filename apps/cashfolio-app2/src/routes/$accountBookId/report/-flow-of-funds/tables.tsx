import { fundFigures } from "./figures";
import { useDisplay, displayColumn } from "../-display";
import type { FundScope } from "@/shared/reporting/flow-of-funds";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import { Button, Modal, Stack, Text, Pagination, Loader } from "@mantine/core";
import type { ColDef, ICellRendererParams } from "ag-grid-enterprise";
import { DATE_COLUMN } from "@/components/grid/column-types";
import { formatUtcDateForLocale } from "@/shared/date";
import { DataGrid } from "@/components/grid/data-grid";
import { useExpandedGroups } from "@/hooks/use-expanded-groups";

import {
  FUND_PAGE_SIZE,
  type LoadFundTransactions,
  type FundAmounts,
  type FundDetailQuery,
  type FundDetailPage,
  type FundNode,
  type FundSummary,
} from "@/shared/reporting/flow-of-funds";
import {
  ReportNameCell,
  getReportRowLabel,
} from "../-breakdown/-account-label";

function action<T>(
  open: (row: T) => void,
  canOpen: (row: T) => boolean,
  t: TFunction<string>,
): ColDef<T> {
  return {
    colId: "actions",
    headerName: t("reports:actions"),
    initialWidth: 100,
    pinned: "right",
    sortable: false,
    cellRenderer: ({ data }: ICellRendererParams<T>) =>
      data && canOpen(data) ? (
        <Button
          variant="subtle"
          size="compact-sm"
          tabIndex={-1}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            open(data);
          }}
        >
          {t("reports:open")}
        </Button>
      ) : null,
    suppressKeyboardEvent: ({ data, event }) => {
      if (
        data &&
        canOpen(data) &&
        event instanceof KeyboardEvent &&
        ["Enter", " "].includes(event.key)
      ) {
        event.preventDefault();
        if (!event.repeat && !event.isComposing) open(data);
        return true;
      }
      return false;
    },
  };
}
type Row = FundNode & {
  parentId?: string;
  name: string;
  valuationRow: boolean;
};
function flatten(
  nodes: FundNode[],
  valuationLabel: string,
  parentId?: string,
  valuation = false,
): Row[] {
  return nodes.flatMap((n) => {
    const valuationRow = valuation || n.id === "valuation";
    const id = valuationRow ? "gl:" + n.id : n.id;
    return [
      {
        ...n,
        id,
        name: n.id === "valuation" ? valuationLabel : n.label,
        parentId,
        valuationRow,
      },
      ...flatten(n.children, valuationLabel, id, valuationRow),
    ];
  });
}
export function FundTable({
  scope,
  summary,
  allocation,
  nodes,
  storageKey,
  format,
  onOpen,
}: {
  scope: FundScope;
  summary: FundSummary;
  allocation: boolean;
  nodes: FundNode[];
  storageKey: string;
  format: Intl.NumberFormat;
  onOpen: (node: FundNode, valuation: boolean) => void;
}) {
  const { t } = useTranslation("reports");

  const display = useDisplay();
  const expansion = useExpandedGroups(storageKey);
  const column = (
    field: keyof FundAmounts,
    headerName: string,
  ): ColDef<Row> => ({
    field,
    headerName,
    initialWidth: 166,
    type: "numericColumn",
    filter: "agNumberColumnFilter",
    valueFormatter: ({ value, data }) =>
      data?.valuationRow && (field === "inflows" || field === "outflows")
        ? ""
        : format.format(value),
    ...(display &&
      (field === "opening" || field === "closing"
        ? {
            headerName: [
              headerName,
              field === "opening" ? display.opening : display.closing,
            ].join(" · "),
            wrapHeaderText: true,
            autoHeaderHeight: true,
          }
        : displayColumn<Row>(
            display,
            (row) => {
              const source = row.id === "total" ? summary : row;
              if (
                row.valuationRow &&
                (field === "inflows" || field === "outflows")
              )
                return;
              return fundFigures(
                display,
                scope,
                source,
                allocation
                  ? "allocation"
                  : row.valuationRow
                    ? "valuation"
                    : "source",
              )[field];
            },
            headerName,
          ))),
    cellStyle: ({ data }) =>
      data?.valuationRow || field === "valuation"
        ? { color: "var(--mantine-color-violet-text)" }
        : null,
  });
  const columns: ColDef<Row>[] = allocation
    ? [
        column("opening", t("reports:openingBalance")),
        column("movement", t("reports:movement")),
        column("valuation", t("reports:gainsLosses")),
        column("change", t("reports:change")),
        column("closing", t("reports:closingBalance")),
      ]
    : [
        column("inflows", t("reports:inflows")),
        column("outflows", t("reports:outflows")),
        column("movement", t("reports:netFlow")),
        column("valuation", t("reports:gainsLosses")),
        column("change", t("reports:change")),
      ];
  columns.push(
    action<Row>(
      (r) => onOpen(r, r.valuationRow),
      (r) => !!r.target,
      t,
    ),
  );
  return (
    <DataGrid
      containerStyle={{ height: 440 }}
      treeData
      treeDataParentIdField="parentId"
      rowData={flatten(nodes, t("reports:gainsLosses"))}
      columnDefs={columns}
      getRowId={({ data }) => data.id}
      {...expansion}
      autoGroupColumnDef={{
        headerName: allocation
          ? t("reports:account")
          : t("reports:counterpart"),
        field: "name",
        minWidth: 205,
        initialFlex: 1,
        filter: "agTextColumnFilter",
        valueGetter: ({ data }) => getReportRowLabel(data),
        cellRendererParams: {
          suppressCount: true,
          innerRenderer: ReportNameCell,
        },
        wrapText: true,
        autoHeight: true,
      }}
      pinnedBottomRowData={[
        { ...summary, id: "total", name: t("reports:total") },
      ]}
      onRowDoubleClicked={({ data, event }) => {
        if (data?.target)
          onOpen(
            data,
            data.valuationRow ||
              (allocation &&
                !!data.valuation &&
                event?.target instanceof Element &&
                !!event.target.closest('[col-id="valuation"]')),
          );
      }}
    />
  );
}

type Detail = FundDetailPage["rows"][number];
export function FundTransactions({
  load,
  onValuation,
  query,
  title,
  format,
  onOpen,
  onClose,
}: {
  load: LoadFundTransactions;
  onValuation?: (accountId: string) => void;
  query: Omit<FundDetailQuery, "page">;
  title: string;
  format: Intl.NumberFormat;
  onOpen: (id: string, date: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("reports");

  const [page, setPage] = useState(1);
  const [result, setResult] = useState<FundDetailPage | null>(null);
  const [error, setError] = useState(false);
  const { accountBookId, accountId, kind, direction, period, scope, revision } =
    query;
  useEffect(() => {
    const controller = new AbortController();
    load({
      signal: controller.signal,
      data: {
        accountBookId,
        accountId,
        kind,
        direction,
        period,
        scope,
        revision,
        page: page - 1,
      },
    }).then(
      (data) => {
        if (!controller.signal.aborted) setResult(data);
      },
      () => {
        if (!controller.signal.aborted) setError(true);
      },
    );
    return () => {
      controller.abort();
    };
  }, [
    load,
    accountBookId,
    accountId,
    kind,
    direction,
    period,
    scope,
    revision,
    page,
  ]);
  const open = (r: Detail) => onOpen(r.id, r.date);
  const columns: ColDef<Detail>[] = [
    {
      field: "date",
      headerName: t("reports:date"),
      type: DATE_COLUMN,
      valueFormatter: ({ value }) =>
        formatUtcDateForLocale(
          new Date(value),
          format.resolvedOptions().locale,
        ),
      initialWidth: 135,
    },
    {
      field: "description",
      headerName: t("reports:transaction"),
      initialFlex: 1,
      minWidth: 160,
      valueFormatter: ({ data }) =>
        (data?.description || t("reports:transaction")) +
        (data?.estimated ? t("reports:estimated") : ""),
    },
    {
      field: "amount",
      headerName: t("reports:amount"),
      type: "numericColumn",
      initialWidth: 158,
      valueFormatter: ({ value }) => format.format(value),
    },
    action<Detail>(open, () => true, t),
  ];
  return (
    <Modal opened onClose={onClose} title={title} size="xl">
      {kind === "valuation" && (
        <Stack gap="xs" mb="sm">
          <Text size="sm">{t("reports:cashListHelp")}</Text>
          {onValuation && (
            <Button
              variant="light"
              size="compact-sm"
              style={{ alignSelf: "flex-start" }}
              onClick={() => onValuation(accountId)}
            >
              {t("reports:viewAccountGains")}
            </Button>
          )}
        </Stack>
      )}
      {error ? (
        <Text c="red">{t("reports:transactionsFailed")}</Text>
      ) : !result ? (
        <Loader />
      ) : result.total ? (
        <Stack>
          <DataGrid
            containerStyle={{ height: 360 }}
            rowData={result.rows}
            columnDefs={columns}
            getRowId={({ data }) => data.id}
            onRowDoubleClicked={({ data }) => {
              if (data) open(data);
            }}
          />
          {result.total > FUND_PAGE_SIZE && (
            <Pagination
              value={page}
              total={Math.ceil(result.total / FUND_PAGE_SIZE)}
              onChange={(n) => {
                setResult(null);
                setPage(n);
              }}
            />
          )}
        </Stack>
      ) : (
        <Text c="dimmed">{t("reports:noTransactions")}</Text>
      )}
    </Modal>
  );
}
