import { expect, test } from "vitest";
import { normalizeUnsignedDecimalText } from "@/shared/units/decimal-text";
import { getNumberFormatSymbols } from "../controls/formatted-number-input";
import { columnTypes, FORMATTED_NUMERIC_COLUMN } from "./column-types";

test.each([
  { formattedNumericMode: "entry" },
  { formattedNumericMode: "display", preservePrecision: true },
])(
  "round-trips en-IN grid amounts through paste in $formattedNumericMode mode",
  (formattedNumeric) => {
    const formatter = columnTypes?.[FORMATTED_NUMERIC_COLUMN]?.valueFormatter;
    if (typeof formatter !== "function")
      throw new Error("Missing numeric formatter");
    const value = "1234567.890001";
    const text = formatter({
      value,
      colDef: { context: { formattedNumeric } },
      context: { userLocale: "en-IN" },
    } as never);
    expect(text).toBe("12,34,567.890001");
    expect(
      normalizeUnsignedDecimalText(text, getNumberFormatSymbols("en-IN")),
    ).toBe(value);
  },
);
