import {
  AG_GRID_LOCALE_DE,
  AG_GRID_LOCALE_ES_ES,
} from "@ag-grid-community/locale";
import type { LocaleText } from "ag-grid-enterprise";
import {
  DEFAULT_USER_LOCALE,
  normalizeUserLocaleInput,
  type UserLocale,
} from "@/user-locale";

// Cashfolio UI copy conventions; instructions and status text use sentence case.
const GRID_UI_TEXT: LocaleText = {
  notEqual: "Does Not Equal",
  lessThan: "Less Than",
  greaterThan: "Greater Than",
  lessThanOrEqual: "Less than or Equal To",
  greaterThanOrEqual: "Greater than or Equal To",
  notContains: "Does Not Contain",
  startsWith: "Begins With",
  endsWith: "Ends With",
  notBlank: "Not Blank",
  andCondition: "And",
  orCondition: "Or",
  yearToDate: "Year to Date",
  ariaFilteringOperator: "Filtering Operator",
  ariaFilterFromValue: "Filter from Value",
  ariaFilterFromValueForColumn: "${variable} Filter from Value",
  ariaFilterToValue: "Filter to Value",
  ariaFilterToValueForColumn: "${variable} Filter to Value",
  ariaColumnFiltered: "Column filtered",
  ariaRowSelectionDisabled: "Row selection is disabled for this row",
  noRowsToShow: "No rows to show",
  invalidDate: "Invalid date",
  invalidNumber: "Invalid number",
  invalidBigInt: "Invalid BigInt",
};

// The bundled Spanish locale mixes formal and informal instructions.
const SPANISH_GRID_UI_TEXT: LocaleText = {
  ...AG_GRID_LOCALE_ES_ES,
  advancedFilterBuilderValidationSelectColumn: "Selecciona una columna.",
  advancedFilterBuilderValidationSelectOption: "Selecciona una opción.",
  advancedFilterBuilderValidationEnterValue: "Ingresa un valor.",
  rowGroupColumnsEmptyMessage: "Arrastra aquí para agrupar filas",
  valueColumnsEmptyMessage: "Arrastra aquí para agregar",
  pivotColumnsEmptyMessage: "Arrastra aquí para definir etiquetas de columna",
  ariaSelectAllRowCells:
    "Presiona Intro para seleccionar todas las celdas de esta fila",
  ariaColumnCellSelection:
    "Presiona Intro para cambiar la selección de todas las celdas visibles de esta columna",
  ariaColumnGroupCellSelection:
    "Presiona Intro para cambiar la selección de todas las celdas visibles de este grupo de columnas",
  ariaColumnGroupExpansion:
    "Presiona Intro para expandir o contraer este grupo de columnas",
  ariaColumnGroupCellSelectionAndExpansion:
    "Presiona Intro para cambiar la selección de todas las celdas visibles de este grupo de columnas. Presiona Alt + Intro para expandir o contraer el grupo",
  ariaDropZoneColumnComponentDescription: "Presiona Supr para eliminar",
  ariaDropZoneColumnValueItemDescription:
    "Presiona Intro para cambiar el tipo de agregación",
  ariaDropZoneColumnGroupItemDescription: "Presiona Intro para ordenar",
  ariaDropZoneColumnSortInstruction: "presiona Intro para ordenar",
  ariaDropZoneColumnMenuInstruction:
    "presiona Alt + flecha abajo para abrir el menú",
  ariaDropZoneColumnRemoveInstruction: "presiona Supr para eliminar",
  calculatedColumnExpressionPlaceholder: "Escribe aquí",
  calculatedColumnExpressionAmbiguousReference:
    'La referencia a la columna "${variable}" es ambigua. Usa la lista de columnas o una ruta de grupo más específica.',
  calculatedColumnExpressionEmpty: "Ingresa una expresión",
  calculatedColumnTitleEmpty: "Ingresa un título",
};

export function getGridLocaleText(
  language: string,
  overrides?: LocaleText,
): LocaleText {
  return {
    ...(language === "es"
      ? SPANISH_GRID_UI_TEXT
      : language === "de"
        ? AG_GRID_LOCALE_DE
        : GRID_UI_TEXT),
    ...overrides,
  };
}

export function getGridUserLocale(context: unknown): UserLocale {
  if (
    typeof context === "object" &&
    context !== null &&
    "userLocale" in context
  ) {
    return normalizeUserLocaleInput(
      (context as { userLocale?: unknown }).userLocale,
    );
  }

  return DEFAULT_USER_LOCALE;
}
