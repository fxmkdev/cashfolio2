import { Select, TextInput } from "@mantine/core";
import type { SelectProps } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import {
  type AgGridReactProps,
  type CustomCellEditorProps,
} from "ag-grid-react";
import { useEffect, useRef, useState } from "react";
import { numericFormatter } from "react-number-format";
import { Unit } from "../../.prisma-client/enums";
import {
  getDateInputValueFormat,
  normalizeDateInputValue,
  normalizeDateInputValueToUtcDay,
} from "../../shared/date";
import { getUnitDisplayDecimals } from "../../shared/units/unit-format";
import { AccountTreeSelect } from "../account-tree/account-tree-select";
import {
  DecimalTextInput,
  FormattedNumberInput,
  getNumberFormatSymbols,
} from "../controls/formatted-number-input";
import { getGridUserLocale } from "./grid-locale";
import {
  type CellEditorDirtyContext,
  useCellEditorDirtyState,
} from "@/hooks/use-cell-editor-dirty-state";

export const FORMATTED_NUMERIC_COLUMN = "formattedNumericColumn";
export const SELECT_COLUMN = "selectColumn";
export const ACCOUNT_TREE_SELECT_COLUMN = "accountTreeSelectColumn";
export const TEXT_COLUMN = "textColumn";
export const DATE_COLUMN = "dateColumn";

type FormattedNumericMode = "display" | "entry";
type SelectColumnOptions = NonNullable<SelectProps["data"]>;
type SelectColumnOption = { label: string; value: string };
type SelectColumnGroup = { group: string; items: SelectColumnOption[] };

type FormattedNumericColDefConfig = {
  formattedNumericMode?: FormattedNumericMode;
  preservePrecision?: boolean;
  getExactValue?: (data: unknown) => string | undefined;
  getDisplayDecimals?: (params: {
    data: unknown;
    value: number | null | undefined;
  }) => number;
};

function getFormattedNumericConfig(
  colDef: unknown,
): FormattedNumericColDefConfig {
  if (typeof colDef !== "object" || colDef === null) {
    return {};
  }

  const context = (colDef as { context?: unknown }).context;
  if (typeof context !== "object" || context === null) {
    return {};
  }

  return ((context as { formattedNumeric?: FormattedNumericColDefConfig })
    .formattedNumeric ?? {}) as FormattedNumericColDefConfig;
}

export function getDefaultDisplayDecimals(data: unknown): number {
  if (
    typeof data === "object" &&
    data !== null &&
    "unit" in data &&
    (data as { unit?: unknown }).unit != null
  ) {
    const row = data as {
      unit: Unit;
      currency?: string | null;
      cryptocurrency?: string | null;
    };
    return getUnitDisplayDecimals({
      unit: row.unit,
      currency: row.currency,
      cryptocurrency: row.cryptocurrency,
    });
  }

  return 2;
}

function isSelectColumnOption(value: unknown): value is SelectColumnOption {
  return (
    typeof value === "object" &&
    value !== null &&
    "value" in value &&
    "label" in value
  );
}

function isSelectColumnGroup(value: unknown): value is SelectColumnGroup {
  return (
    typeof value === "object" &&
    value !== null &&
    "items" in value &&
    Array.isArray((value as { items?: unknown }).items)
  );
}

function findSelectOptionLabel(
  options: SelectColumnOptions,
  value: unknown,
): string {
  for (const option of options) {
    if (typeof option === "string") {
      if (option === value) return option;
      continue;
    }

    if (isSelectColumnGroup(option)) {
      const label = findSelectOptionLabel(option.items, value);
      if (label) return label;
      continue;
    }

    if (isSelectColumnOption(option) && option.value === value) {
      return option.label;
    }
  }

  return "";
}

function FormattedNumericCellEditor({
  value,
  initialValue,
  onValueChange,
  data,
  colDef,
  context,
}: CustomCellEditorProps) {
  useCellEditorDirtyState({ value, initialValue, context });
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.select();
  }, []);

  const config = getFormattedNumericConfig(colDef);
  const mode = config.formattedNumericMode ?? "display";
  if (mode === "entry")
    return (
      <DecimalTextInput
        ref={ref}
        variant="unstyled"
        px={12}
        locale={getGridUserLocale(context)}
        value={value}
        onChange={(text) => onValueChange(text || undefined)}
      />
    );
  const decimals =
    config.getDisplayDecimals?.({
      data,
      value: typeof value === "number" ? value : Number(value),
    }) ?? getDefaultDisplayDecimals(data);

  return (
    <FormattedNumberInput
      ref={ref}
      hideControls
      variant="unstyled"
      px={12}
      locale={getGridUserLocale(context)}
      decimalScale={decimals}
      fixedDecimalScale={false}
      value={value}
      onValueChange={({ floatValue }) => onValueChange(floatValue)}
    />
  );
}

function useDropdownKeyboard(colDef: CustomCellEditorProps["colDef"]) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    // The column outlives the editor. Keep its selection shortcuts intact.
    const previous = colDef.suppressKeyboardEvent;
    colDef.suppressKeyboardEvent = (params) =>
      params.event.key === "Enter" || (previous?.(params) ?? false);
    return () => {
      colDef.suppressKeyboardEvent = previous;
    };
  }, [colDef, open]);
  return {
    onDropdownOpen: () => setOpen(true),
    onDropdownClose: () => setOpen(false),
  };
}

function SelectCellEditor({
  colDef,
  options: paramsOptions,
  searchable,
  value,
  initialValue,
  context,
  onValueChange,
}: CustomCellEditorProps & {
  searchable?: boolean;
  options?: SelectColumnOptions;
}) {
  useCellEditorDirtyState({ value, initialValue, context });
  const options = paramsOptions ?? colDef.context?.options ?? [];
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.select();
  }, []);

  const dropdownKeyboard = useDropdownKeyboard(colDef);

  return (
    <Select
      ref={ref}
      variant="unstyled"
      pl={12}
      selectFirstOptionOnChange
      searchable={searchable ?? true}
      withAlignedLabels
      data={options}
      {...dropdownKeyboard}
      value={value}
      onChange={(nextValue) => onValueChange(nextValue)}
    />
  );
}

export type PendingAccountEdit = { rowId: string; accountId: string | null };

type AccountEditorContext = CellEditorDirtyContext & {
  onPendingAccountChange?: (edit: PendingAccountEdit | undefined) => void;
};

function AccountTreeSelectCellEditor({
  colDef,
  value,
  initialValue,
  context,
  onValueChange,
  node,
}: CustomCellEditorProps<unknown, string, AccountEditorContext>) {
  useCellEditorDirtyState({ value, initialValue, context });
  const onPendingChange = context?.onPendingAccountChange;
  const rowId = node.id;
  useEffect(() => {
    if (!onPendingChange || !rowId || value === initialValue) return;
    onPendingChange({ rowId, accountId: value ?? null });
    return () => onPendingChange(undefined);
  }, [initialValue, onPendingChange, rowId, value]);
  const options = colDef.context?.options ?? [];
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.select();
  }, []);

  const dropdownKeyboard = useDropdownKeyboard(colDef);

  return (
    <AccountTreeSelect
      ref={ref}
      variant="unstyled"
      pl={12}
      accounts={options}
      {...dropdownKeyboard}
      value={value ?? null}
      onChange={(nextValue) => onValueChange(nextValue)}
    />
  );
}

function TextCellEditor({
  value,
  initialValue,
  context,
  onValueChange,
}: CustomCellEditorProps) {
  useCellEditorDirtyState({ value, initialValue, context });
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.select();
  }, []);

  return (
    <TextInput
      ref={ref}
      variant="unstyled"
      px={12}
      value={value}
      onChange={(event) => onValueChange(event.currentTarget.value)}
    />
  );
}

function DateCellEditor({
  value,
  initialValue,
  onValueChange,
  startDate,
  context,
}: CustomCellEditorProps & {
  startDate?: string | Date;
  context?: unknown;
}) {
  const locale = getGridUserLocale(context);
  const initialTime = normalizeDateInputValueToUtcDay(
    initialValue,
    locale,
  )?.getTime();
  const setHasPendingInput = useCellEditorDirtyState({
    value: normalizeDateInputValueToUtcDay(value, locale)?.getTime(),
    initialValue: initialTime,
    context: context as CustomCellEditorProps["context"],
  });
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.select();
  }, []);

  return (
    <DateInput
      ref={ref}
      variant="unstyled"
      px={12}
      valueFormat={getDateInputValueFormat(locale)}
      dateParser={(nextValue) => normalizeDateInputValue(nextValue, locale)}
      minDate={startDate}
      value={value}
      onChange={(nextValue) => {
        setHasPendingInput(false);
        onValueChange(nextValue);
      }}
      onInput={(event) =>
        setHasPendingInput(
          normalizeDateInputValueToUtcDay(
            event.currentTarget.value,
            locale,
          )?.getTime() !== initialTime ||
            (event.currentTarget.value !== "" &&
              !normalizeDateInputValue(event.currentTarget.value, locale)),
        )
      }
    />
  );
}

export const columnTypes: AgGridReactProps["columnTypes"] = {
  [FORMATTED_NUMERIC_COLUMN]: {
    headerClass: "ag-right-aligned-header",
    cellClass: "ag-right-aligned-cell",
    valueFormatter: ({ value, data, colDef, context }) => {
      const format = getNumberFormatSymbols(getGridUserLocale(context));
      if (value == null) {
        return "";
      }

      const config = getFormattedNumericConfig(colDef);
      const mode = config.formattedNumericMode ?? "display";
      if (mode === "entry") {
        return numericFormatter(value.toString(), format);
      }

      const decimals =
        config.getDisplayDecimals?.({
          data,
          value: typeof value === "number" ? value : Number(value),
        }) ?? getDefaultDisplayDecimals(data);

      const text =
        (data != null ? config.getExactValue?.(data) : undefined) ??
        value.toString();
      return numericFormatter(text, {
        ...format,
        decimalScale: config.preservePrecision
          ? Math.max(decimals, text.split(".")[1]?.length ?? 0)
          : decimals,
        fixedDecimalScale: true,
      });
    },
    cellEditor: FormattedNumericCellEditor,
  },
  [SELECT_COLUMN]: {
    valueFormatter: ({ value, colDef }) =>
      findSelectOptionLabel(colDef.context?.options ?? [], value),
    cellEditor: SelectCellEditor,
  },
  [ACCOUNT_TREE_SELECT_COLUMN]: {
    valueFormatter: ({ value, colDef }) =>
      (colDef.context?.options ?? []).find(
        (o: { label: string; value: string }) => o.value === value,
      )?.label ??
      (value
        ? (colDef.context?.unavailable?.(value) ??
          `${value} (no longer available)`)
        : ""),
    cellEditor: AccountTreeSelectCellEditor,
  },
  [TEXT_COLUMN]: {
    cellEditor: TextCellEditor,
  },
  [DATE_COLUMN]: {
    headerClass: "ag-right-aligned-header",
    cellClass: "ag-right-aligned-cell",
    cellEditor: DateCellEditor,
  },
};
