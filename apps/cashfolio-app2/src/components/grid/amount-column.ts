import type { Unit } from "@/.prisma-client/enums";
import { isReferenceCurrencyUnit } from "@/shared/units/reference-currency-display";
import { getCurrencyDecimals } from "@/shared/units/unit-format";
import type { ColDef } from "ag-grid-enterprise";
import { numericFormatter } from "react-number-format";
import { getNumberFormatSymbols } from "../controls/formatted-number-input";
import { FORMATTED_NUMERIC_COLUMN } from "./column-types";
import { getDefaultDisplayDecimals } from "./numeric-format";
import { getGridUserLocale } from "./grid-locale";
import classes from "./amount-column.module.css";

// Keep the numeric grid value for sorting and filtering. The server supplies
// plain decimal text only for amounts in their original unit.
export function amountColumn<Row>(
  getExactValue: (row: Row) => string | undefined,
  decimals: (row: Row) => number = getDefaultDisplayDecimals,
) {
  function hiddenPrecision(data?: Row, value?: number | null) {
    if (!data || value == null) return;
    const exact = getExactValue(data);
    const fraction = exact?.split(".")[1];
    return fraction && /[1-9]/.test(fraction.slice(decimals(data)))
      ? exact
      : undefined;
  }

  return {
    type: FORMATTED_NUMERIC_COLUMN,
    context: {
      formattedNumeric: {
        getExactValue,
        getDisplayDecimals: ({ data }: { data?: Row }) =>
          data && decimals(data),
      },
    },
    cellClassRules: {
      [classes.rounded]: ({ data, value }) =>
        hiddenPrecision(data, value) != null,
    },
    tooltip: ({ data, value, context, api, valueFormatted }) => {
      const exact = hiddenPrecision(data, value);
      if (exact != null) {
        return numericFormatter(
          exact,
          getNumberFormatSymbols(getGridUserLocale(context)),
        );
      }
      // Transactions enables ordinary text tooltips for all its columns.
      return api.getGridOption("defaultColDef")?.tooltip === true
        ? valueFormatted
        : undefined;
    },
  } satisfies ColDef<Row>;
}

export function bookingAmountColumns<
  Row extends {
    exactAmount?: string;
    unit: Unit | null;
    currency: string | null;
  },
>(referenceCurrency: string | null) {
  const referenceDecimals = getCurrencyDecimals(referenceCurrency);
  return {
    bookingAmount: amountColumn<Row>((row) => row.exactAmount),
    referenceAmount: amountColumn<Row>(
      (row) =>
        isReferenceCurrencyUnit({
          unit: row.unit,
          currency: row.currency,
          referenceCurrency,
        })
          ? row.exactAmount
          : undefined,
      () => referenceDecimals,
    ),
  };
}
