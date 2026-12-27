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
): ColDef<T> {
  return {
    headerName: "Actions",
    width: 100,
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
          Open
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
  parentId?: string,
  valuation = false,
): Row[] {
  return nodes.flatMap((n) => {
    const valuationRow = valuation || n.id === "valuation";
    const id = valuationRow ? "gl:" + n.id : n.id;
    return [
      { ...n, id, name: n.label, parentId, valuationRow },
      ...flatten(n.children, id, valuationRow),
    ];
  });
}
export function FundTable({
  summary,
  allocation,
  nodes,
  storageKey,
  format,
  onOpen,
}: {
  summary: FundSummary;
  allocation: boolean;
  nodes: FundNode[];
  storageKey: string;
  format: Intl.NumberFormat;
  onOpen: (node: FundNode, valuation: boolean) => void;
}) {
  const expansion = useExpandedGroups(storageKey);
  const column = (
    field: keyof FundAmounts,
    headerName: string,
  ): ColDef<Row> => ({
    field,
    headerName,
    width: 166,
    type: "numericColumn",
    filter: "agNumberColumnFilter",
    valueFormatter: ({ value, data }) =>
      data?.valuationRow && (field === "inflows" || field === "outflows")
        ? ""
        : format.format(value),
    cellStyle: ({ data }) =>
      data?.valuationRow || field === "valuation"
        ? { color: "var(--mantine-color-violet-text)" }
        : null,
  });
  const columns: ColDef<Row>[] = allocation
    ? [
        column("opening", "Opening Balance"),
        column("movement", "Transaction Movement"),
        column("valuation", "Gains/Losses"),
        column("change", "Total Change"),
        column("closing", "Closing Balance"),
      ]
    : [
        column("inflows", "Inflows"),
        column("outflows", "Outflows"),
        column("movement", "Net Flow"),
        column("valuation", "Gains/Losses"),
        column("change", "Total Change"),
      ];
  columns.push(
    action<Row>(
      (r) => onOpen(r, r.valuationRow),
      (r) => !!r.target,
    ),
  );
  return (
    <DataGrid
      containerStyle={{ height: 440 }}
      treeData
      treeDataParentIdField="parentId"
      rowData={flatten(nodes)}
      columnDefs={columns}
      getRowId={({ data }) => data.id}
      {...expansion}
      autoGroupColumnDef={{
        headerName: allocation ? "Account" : "Counterpart",
        field: "name",
        minWidth: 205,
        flex: 1,
        filter: "agTextColumnFilter",
        valueGetter: ({ data }) => getReportRowLabel(data),
        cellRendererParams: {
          suppressCount: true,
          innerRenderer: ReportNameCell,
        },
        wrapText: true,
        autoHeight: true,
      }}
      pinnedBottomRowData={[{ ...summary, id: "total", name: "Total" }]}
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
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<FundDetailPage | null>(null);
  const [error, setError] = useState(false);
  const { accountBookId, accountId, kind, direction, period, scope, revision } =
    query;
  useEffect(() => {
    let active = true;
    load({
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
        if (active) setResult(data);
      },
      () => {
        if (active) setError(true);
      },
    );
    return () => {
      active = false;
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
      headerName: "Date",
      type: DATE_COLUMN,
      valueFormatter: ({ value }) =>
        formatUtcDateForLocale(
          new Date(value),
          format.resolvedOptions().locale,
        ),
      width: 135,
    },
    {
      field: "description",
      headerName: "Transaction",
      flex: 1,
      minWidth: 160,
      valueFormatter: ({ data }) =>
        data?.description + (data?.estimated ? " (estimated)" : ""),
    },
    {
      field: "amount",
      headerName: "Amount",
      type: "numericColumn",
      width: 158,
      valueFormatter: ({ value }) => format.format(value),
    },
    action<Detail>(open, () => true),
  ];
  return (
    <Modal opened onClose={onClose} title={title} size="xl">
      {kind === "valuation" && (
        <Stack gap="xs" mb="sm">
          <Text size="sm">
            The list shows recorded cash adjustments. Exchange rates can also
            change the balance without a booking.
          </Text>
          {onValuation && (
            <Button
              variant="light"
              size="compact-sm"
              style={{ alignSelf: "flex-start" }}
              onClick={() => onValuation(accountId)}
            >
              View Account Gains/Losses
            </Button>
          )}
        </Stack>
      )}
      {error ? (
        <Text c="red">
          Unable to load transactions. Refresh the report and try again.
        </Text>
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
        <Text c="dimmed">No matching transactions for this period.</Text>
      )}
    </Modal>
  );
}
