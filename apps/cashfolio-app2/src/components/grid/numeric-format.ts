import type { ValueFormatterFunc } from "ag-grid-enterprise";
import { numericFormatter } from "react-number-format";
import type { Unit } from "../../.prisma-client/enums";
import { getUnitDisplayDecimals } from "../../shared/units/unit-format";
import { getNumberFormatSymbols } from "../controls/formatted-number-input";
import { getGridUserLocale } from "./grid-locale";

type FormattedNumericColDefConfig = {
  formattedNumericMode?: "display" | "entry";
  preservePrecision?: boolean;
  getExactValue?: (data: unknown) => string | undefined;
  getDisplayDecimals?: (params: {
    data: unknown;
    value: number | null | undefined;
  }) => number;
};

export function getFormattedNumericConfig(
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

export const formatNumericCell: ValueFormatterFunc = ({
  value,
  data,
  colDef,
  context,
}) => {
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
};
