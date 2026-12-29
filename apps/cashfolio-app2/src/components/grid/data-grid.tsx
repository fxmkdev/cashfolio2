import { useTranslation } from "react-i18next";
import { usePrevious } from "@mantine/hooks";
import { AgGridReact, type AgGridReactProps } from "ag-grid-react";
import { gridTheme } from "./grid-theme";
import { columnTypes } from "./column-types";
import { ensureGridModulesRegistered } from "../../ag-grid-modules";
import { formatUtcDateForLocale } from "@/shared/date";
import { useUserLocale } from "@/user-locale-context";
import { useMemo } from "react";
import { getGridUserLocale, getGridLocaleText } from "./grid-locale";
import { handleRowSelectionSpace } from "./row-selection";
import { hasSameColumns } from "./column-order";

ensureGridModulesRegistered();

const tooltipOffset = { vertical: 6, horizontal: 0 };

export const unsortableColumnDefaults = {
  sortable: false,
  suppressHeaderMenuButton: true,
};

export function DataGrid({
  context,
  localeText,
  defaultColDef,
  ...props
}: AgGridReactProps & { ref?: React.Ref<AgGridReact> }) {
  const { i18n } = useTranslation();
  const language = i18n.language;
  const userLocale = useUserLocale();
  const previousColumns = usePrevious(props.columnDefs);
  const resolvedContext = useMemo(
    () => ({ ...context, userLocale }),
    [context, userLocale],
  );
  const resolvedLocaleText = useMemo(
    () => getGridLocaleText(language, localeText),
    [language, localeText],
  );
  const multiRow =
    typeof props.rowSelection === "object" &&
    props.rowSelection.mode === "multiRow";
  const resolvedDefaultColDef = useMemo(
    () =>
      multiRow
        ? { suppressKeyboardEvent: handleRowSelectionSpace, ...defaultColDef }
        : defaultColDef,
    [defaultColDef, multiRow],
  );

  return (
    // AG Grid reads localeText only when the grid is created.
    <AgGridReact
      key={language}
      singleClickEdit={true}
      maintainColumnOrder={hasSameColumns(previousColumns, props.columnDefs)}
      defaultColDef={resolvedDefaultColDef}
      tooltipAnchor="pointer"
      tooltipPosition="bottom-start"
      tooltipOffset={tooltipOffset}
      tooltipHideDelay={10000}
      theme={gridTheme}
      columnTypes={columnTypes}
      dataTypeDefinitions={dataTypeDefinitions}
      context={resolvedContext}
      localeText={resolvedLocaleText}
      {...props}
    />
  );
}

export const dataTypeDefinitions: AgGridReactProps["dataTypeDefinitions"] = {
  dateString: {
    baseDataType: "dateString",
    extendsDataType: "dateString",

    valueFormatter: ({ context, value }) =>
      value
        ? formatUtcDateForLocale(new Date(value), getGridUserLocale(context))
        : "",
  },
};
