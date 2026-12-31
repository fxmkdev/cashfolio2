import { expect, test } from "vitest";
import { Unit } from "@/.prisma-client/enums";
import { bookingAmountColumns } from "./amount-column";
import { columnTypes, FORMATTED_NUMERIC_COLUMN } from "./column-types";
import classes from "./amount-column.module.css";

const { bookingAmount, referenceAmount } = bookingAmountColumns("CHF");

function display(
  exactAmount: string,
  unit: Unit = Unit.CURRENCY,
  currency: string | null = "CHF",
  value: number | null = Number(exactAmount),
  column = bookingAmount,
) {
  const formatter = columnTypes?.[FORMATTED_NUMERIC_COLUMN]?.valueFormatter;
  if (typeof formatter !== "function")
    throw new Error("Missing numeric formatter");
  const params = {
    colDef: column,
    api: { getGridOption: () => undefined },
    data: { exactAmount, unit, currency, cryptocurrency: "BTC" },
    value,
    context: { userLocale: "de-DE" },
  } as never;
  return {
    text: formatter(params),
    rounded: column.cellClassRules[classes.rounded](params),
    tooltip: column.tooltip(params),
  };
}

test("uses the same locale for the display and full decimal text, even beyond number precision", () => {
  expect(
    display("12345678901234567890.120000000000000000000000000001"),
  ).toEqual({
    text: "12.345.678.901.234.567.890,12",
    rounded: true,
    tooltip: "12.345.678.901.234.567.890,120000000000000000000000000001",
  });
  expect(display("-0.00000001")).toEqual({
    text: "-0,00",
    rounded: true,
    tooltip: "-0,00000001",
  });
});

test("leaves exact and empty cells unmarked", () => {
  for (const cell of [
    display("1.2300"),
    display("0"),
    display("1.003", Unit.CURRENCY, "CHF", null),
  ]) {
    expect(cell.rounded).toBe(false);
    expect(cell.tooltip).toBeUndefined();
  }
});

test("keeps the default formatted tooltip for converted transaction amounts", () => {
  const params = {
    value: 1.234,
    valueFormatted: "1.23",
    data: { unit: Unit.CURRENCY, currency: "EUR", exactAmount: "2.345" },
    api: { getGridOption: () => ({ tooltip: true }) },
  } as never;
  expect(referenceAmount.tooltip(params)).toBe("1.23");
  expect(referenceAmount.cellClassRules[classes.rounded](params)).toBe(false);
});

test("uses the original unit and excludes FX and security valuations even at a rate of one", () => {
  expect(display("1.2", Unit.SECURITY, null)).toEqual({
    text: "1",
    rounded: true,
    tooltip: "1,2",
  });
  expect(display("0.000001", Unit.CRYPTOCURRENCY, null)).toEqual({
    text: "0,00000",
    rounded: true,
    tooltip: "0,000001",
  });
  expect(
    display("1.004", Unit.CURRENCY, "CHF", 1.004, referenceAmount).tooltip,
  ).toBe("1,004");
  for (const unit of [Unit.CURRENCY, Unit.SECURITY, Unit.CRYPTOCURRENCY]) {
    expect(display("1.004", unit, "EUR", 1.004, referenceAmount)).toEqual({
      text: "1,00",
      rounded: false,
      tooltip: undefined,
    });
  }
});
