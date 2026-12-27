import { Stack } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { DataGrid } from "@/components/grid/data-grid";
import { gridTheme } from "@/components/grid/grid-theme";
import { StatementImportReviewSummary } from "./file-controls";
import { isStatementImportReviewDraftRow } from "./page-controller";
import type { useStatementImportReviewState } from "./page-review-state";

const statementImportGridTheme = gridTheme.withParams({
  selectedRowBackgroundColor: "transparent",
});

export function StatementReviewGrid({
  state,
  onCellEditorDirtyChange,
}: {
  state: ReturnType<typeof useStatementImportReviewState>;
  onCellEditorDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useTranslation("grid");
  return (
    <Stack
      gap={0}
      flex={1}
      mih={0}
      onClickCapture={state.handleInclusionClickCapture}
      onKeyDownCapture={state.handleInclusionKeyDownCapture}
    >
      <StatementImportReviewSummary summaryText={state.summaryText} />

      <DataGrid
        context={{
          onCellEditorDirtyChange,
        }}
        theme={statementImportGridTheme}
        containerStyle={{
          flex: 1,
          minHeight: 0,
          borderTopLeftRadius: 0,
          borderTopRightRadius: 0,
        }}
        rowData={state.reviewRows}
        columnDefs={state.columnDefs}
        suppressColumnVirtualisation={true}
        getRowId={({ data }) => data.id}
        defaultColDef={{
          editable: false,
          sortable: false,
          suppressHeaderMenuButton: true,
        }}
        rowClassRules={{
          "statement-import-row-ignored": ({ data }) =>
            !!data && "ignored" in data && !!data.ignored,
        }}
        rowSelection={{
          mode: "multiRow",
          checkboxes: ({ data }) => isStatementImportReviewDraftRow(data),
          headerCheckbox: true,
          hideDisabledCheckboxes: true,
          isRowSelectable: ({ data }) => isStatementImportReviewDraftRow(data),
          enableClickSelection: false,
        }}
        selectionColumnDef={{
          pinned: "left",
          headerTooltip: t("inclusionHint"),
          resizable: false,
          suppressKeyboardEvent: state.suppressInclusionKeyboardEvent,
        }}
        localeText={{
          ariaRowToggleSelection: t("toggle"),
          ariaRowSelectAll: t("toggleAll"),
          ariaHeaderSelection: t("includeAll"),
          ariaRowSelect: t("include"),
          ariaRowDeselect: t("ignore"),
        }}
        onGridReady={state.handleInclusionGridReady}
        onRowSelected={state.handleInclusionRowSelected}
        onSortChanged={state.resetInclusionAnchor}
        onFilterChanged={state.resetInclusionAnchor}
        onCellValueChanged={state.handleDraftCellChange}
        onSelectionChanged={state.handleSelectionChange}
        onRowDataUpdated={state.handleReviewRowsUpdated}
        onFirstDataRendered={state.handleReviewRowsUpdated}
      />
    </Stack>
  );
}
