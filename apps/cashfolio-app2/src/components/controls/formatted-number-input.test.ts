import { describe, expect, test } from "vitest";
import { getNumberFormatSymbols } from "./formatted-number-input";

describe("getNumberFormatSymbols", () => {
  test.each([
    ["es-MX", ",", "."],
    ["es-AR", ".", ","],
    ["es-CR", "\u00a0", ","],
  ])(
    "uses regional Spanish separators for %s",
    (locale, thousandSeparator, decimalSeparator) => {
      expect(getNumberFormatSymbols(locale)).toEqual({
        thousandsGroupStyle: "thousand",
        thousandSeparator,
        decimalSeparator,
      });
    },
  );

  test("resolves locale-specific decimal and grouping symbols", () => {
    expect(getNumberFormatSymbols("en-US")).toEqual({
      thousandsGroupStyle: "thousand",
      thousandSeparator: ",",
      decimalSeparator: ".",
    });
    const deChSymbols = getNumberFormatSymbols("de-CH");
    expect(["'", "’"]).toContain(deChSymbols.thousandSeparator);
    expect(deChSymbols.decimalSeparator).toBe(".");
    expect(getNumberFormatSymbols("fr-FR")).toEqual({
      thousandsGroupStyle: "thousand",
      thousandSeparator: " ",
      decimalSeparator: ",",
    });
  });
});
