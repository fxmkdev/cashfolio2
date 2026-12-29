import {
  providerFailure,
  type ProviderFailure,
} from "@/shared/securities/failures";
import { providerMessage } from "./provider-message";
import { useTranslation } from "react-i18next";
import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
} from "react";
import {
  PaginationModule,
  ServerSideRowModelModule,
  ServerSideRowModelApiModule,
  type ColDef,
  type GridApi,
  type IServerSideDatasource,
  type ILoadingCellRendererParams,
} from "ag-grid-enterprise";
import {
  Alert,
  Button,
  Group,
  Pagination,
  Skeleton,
  Text,
} from "@mantine/core";
import { useGlobalLoading } from "../navigation/global-loading";
import { useUserLocale } from "@/user-locale-context";
import {
  getExchangeLabel,
  getHistoryLabel,
} from "@/shared/securities/contracts";
import { DataGrid } from "../grid/data-grid";
import { keepSelectedRowOnClick } from "../grid/row-selection";
import { TEXT_COLUMN } from "../grid/column-types";
import {
  RESULTS_PAGE_SIZE,
  type SecurityListing,
  type SecuritiesDataSource,
} from "./types";
import classes from "./security-search.module.css";

export type SecurityResultsGridHandle = { focusListing: (id: string) => void };
export function SecurityResultsGrid({
  source,
  page,
  selectedId,
  onPageChange,
  onSelect,
  ref,
}: {
  source: SecuritiesDataSource;
  page: number;
  selectedId: string | null;
  onPageChange: (page: number) => void;
  onSelect: (id: string | null) => void;
  ref?: Ref<SecurityResultsGridHandle>;
}) {
  const { t } = useTranslation("grid");
  const locale = useUserLocale();
  const [api, setApi] = useState<GridApi<SecurityListing> | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [pending, setPending] = useState(0);
  useGlobalLoading(pending > 0);
  const [initialPage] = useState(page);
  const latestRequest = useRef(0);
  const [error, setError] = useState<
    "missing" | "failed" | ProviderFailure | null
  >(null);
  const requests = useRef(new Set<AbortController>());
  useEffect(() => {
    const pending = requests.current;
    return () => {
      for (const request of pending) request.abort();
      pending.clear();
    };
  }, [source]);
  const columns = useMemo<ColDef<SecurityListing>[]>(() => {
    return [
      {
        field: "name",
        headerName: t("organize:name"),
        minWidth: 240,
        initialFlex: 2,
      },
      {
        field: "symbol",
        headerName: t("securities:symbol"),
        initialWidth: 120,
      },
      {
        field: "exchange",
        headerName: t("securities:exchange"),
        minWidth: 250,
        initialFlex: 1,
        valueGetter: ({ data }) =>
          data ? getExchangeLabel(data, t) : t("securities:unknown"),
      },
      {
        field: "country",
        headerName: t("securities:country"),
        initialWidth: 150,
        valueGetter: ({ data }) => data?.country ?? t("securities:unknown"),
      },
      {
        field: "hasHistory",
        headerName: t("securities:historical"),
        initialWidth: 170,
        cellDataType: false,
        valueGetter: ({ data }) => getHistoryLabel(data?.hasHistory ?? null, t),
      },
    ];
  }, [t]);
  const datasource = useMemo<IServerSideDatasource<SecurityListing>>(
    () => ({
      async getRows(params) {
        const controller = new AbortController();
        requests.current.add(controller);
        setPending((value) => value + 1);
        const requestId = ++latestRequest.current;
        try {
          const result = await source.loadPage(
            { offset: params.request.startRow ?? 0, limit: RESULTS_PAGE_SIZE },
            controller.signal,
          );
          if (controller.signal.aborted) return;
          if (
            (params.request.startRow ?? 0) > 0 &&
            (params.request.startRow ?? 0) >= result.totalCount
          ) {
            if (requestId === latestRequest.current) {
              setTotalCount(result.totalCount);
              setError("missing");
            }
            // Reporting a reduced row count as success would make AG Grid fetch
            // a clamped page automatically. Recovery must remain an explicit action.
            params.fail();
            return;
          }
          if (requestId === latestRequest.current) {
            setError(null);
            setTotalCount(result.totalCount);
          }
          params.success({
            rowData: result.rows,
            rowCount: result.totalCount,
          });
        } catch (error) {
          if (controller.signal.aborted) return;
          if (requestId === latestRequest.current)
            setError(providerFailure(error) ?? "failed");
          params.fail();
        } finally {
          requests.current.delete(controller);
          if (!controller.signal.aborted) setPending((value) => value - 1);
        }
      },
    }),
    [source],
  );
  function syncSelection(gridApi: GridApi<SecurityListing>) {
    gridApi.forEachNode((node) => {
      if (node.isSelected() !== (node.id === selectedId))
        node.setSelected(node.id === selectedId);
    });
  }
  useEffect(() => {
    if (!api || api.isDestroyed()) return;
    api.paginationGoToPage(page - 1);
  }, [api, page]);
  useEffect(() => {
    if (!api || api.isDestroyed()) return;
    api.forEachNode((node) => {
      if (node.isSelected() !== (node.id === selectedId))
        node.setSelected(node.id === selectedId);
    });
  }, [api, selectedId]);
  useImperativeHandle(
    ref,
    () => ({
      focusListing(id) {
        if (!api || api.isDestroyed()) return;
        const node = api.getRowNode(id);
        const first = api.paginationGetCurrentPage() * RESULTS_PAGE_SIZE;
        if (
          node?.displayed &&
          node.rowIndex != null &&
          node.rowIndex >= first &&
          node.rowIndex < first + RESULTS_PAGE_SIZE
        ) {
          api.ensureIndexVisible(node.rowIndex);
          api.setFocusedCell(node.rowIndex, "name");
        } else container.current?.focus();
      },
    }),
    [api],
  );
  const number = new Intl.NumberFormat(locale);
  return (
    <div className={classes.resultsGridArea}>
      {error && (
        <Alert color="red" role="alert">
          <Text size="sm">
            {error === "missing"
              ? t("securities:missingPage")
              : error === "failed"
                ? t("securities:resultsError")
                : providerMessage(error, t)}
          </Text>
          {(error === "failed" || error === "missing") && (
            <Button variant="light" onClick={() => api?.retryServerSideLoads()}>
              {t("securities:retryResults")}
            </Button>
          )}
          {page > 1 && (error === "missing" || error === "failed") && (
            <Button variant="light" onClick={() => onPageChange(1)}>
              {t("securities:first")}
            </Button>
          )}
        </Alert>
      )}
      <Group justify="space-between" mih={30}>
        <Text
          size="sm"
          role="status"
          aria-label={t("securities:count")}
          aria-busy={totalCount === null && !error}
        >
          {totalCount === null
            ? !error && (
                <Skeleton
                  height={16}
                  width={90}
                  aria-label={t("securities:loadingCount")}
                />
              )
            : t("securities:listings", {
                count: totalCount,
                number: number.format(totalCount),
              })}
        </Text>
      </Group>
      <div
        className={classes.grid}
        ref={container}
        tabIndex={-1}
        role="region"
        aria-label={t("securities:results")}
        aria-busy={pending > 0}
      >
        <DataGrid
          modules={[
            PaginationModule,
            ServerSideRowModelModule,
            ServerSideRowModelApiModule,
          ]}
          initialState={{
            pagination: { page: initialPage - 1, pageSize: RESULTS_PAGE_SIZE },
          }}
          serverSideInitialRowCount={initialPage * RESULTS_PAGE_SIZE}
          rowModelType="serverSide"
          serverSideDatasource={datasource}
          suppressServerSideFullWidthLoadingRow
          cacheBlockSize={RESULTS_PAGE_SIZE}
          maxBlocksInCache={3}
          columnDefs={columns}
          defaultColDef={defaultColumn}
          getRowId={({ data }) => data.id}
          rowSelection={{
            mode: "singleRow",
            isRowSelectable: ({ data }) => !!data,
            checkboxes: false,
            enableClickSelection: true,
          }}
          pagination
          paginationPageSize={RESULTS_PAGE_SIZE}
          paginationPageSizeSelector={false}
          suppressPaginationPanel
          localeText={{ noRowsToShow: t("noSecurities") }}
          onGridReady={({ api: readyApi }) => setApi(readyApi)}
          onModelUpdated={({ api: gridApi }) => syncSelection(gridApi)}
          onSelectionChanged={({ api: gridApi, source: eventSource }) => {
            if (
              eventSource === "rowClicked" ||
              eventSource === "spaceKey" ||
              eventSource === "checkboxSelected"
            )
              onSelect(gridApi.getSelectedRows()[0]?.id ?? null);
          }}
        />
      </div>
      <Group justify="space-between" gap="xs">
        <Text size="sm" c="dimmed">
          {t("securities:select")}
        </Text>
        {totalCount !== null && totalCount > 0 && (
          <Pagination
            aria-label={t("securities:pages")}
            getControlProps={(control) => ({
              "aria-label": {
                first: t("securities:first"),
                last: t("securities:last"),
                previous: t("securities:previous"),
                next: t("securities:next"),
              }[control],
            })}
            getItemProps={(item) => ({
              "aria-label": t("securities:page", {
                number: number.format(item),
              }),
            })}
            total={Math.ceil(totalCount / RESULTS_PAGE_SIZE)}
            value={page}
            onChange={onPageChange}
            size="sm"
          />
        )}
      </Group>
    </div>
  );
}
const defaultColumn: ColDef<SecurityListing> = {
  ...keepSelectedRowOnClick,
  type: TEXT_COLUMN,
  loadingCellRenderer: SecurityLoadingCell,
  sortable: false,
  resizable: true,
  filter: false,
  floatingFilter: false,
  suppressHeaderFilterButton: true,
  suppressHeaderMenuButton: true,
};

function SecurityLoadingCell({
  node,
}: ILoadingCellRendererParams<SecurityListing>) {
  if (node.failedLoad) return null;
  return (
    <div
      className={classes.loadingCell}
      aria-hidden="true"
      data-testid="security-result-skeleton"
    >
      <Skeleton height={12} width="70%" animate={false} />
    </div>
  );
}
