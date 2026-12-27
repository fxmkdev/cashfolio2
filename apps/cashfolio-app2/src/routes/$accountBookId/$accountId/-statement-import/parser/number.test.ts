import { expect, test } from "vitest";
import { currentAccount } from "../test-fixtures";
import { parseStatementImportCsv } from "./index";
import { normalizeNumberValue } from "./number";

function parse(value: string, thousandsSeparator: "." | " " = ".") {
  return normalizeNumberValue({
    value,
    field: "amount",
    numberFormat: { decimalSeparator: ",", thousandsSeparator },
    sourceRowNumber: 2,
    required: true,
  });
}

test.each(["42.35", "0.001", "-0.001", "1.000,1.23", "12.34.567", "1e-12"])(
  "reports a CSV number issue before removing invalid grouping in %s",
  (value) => {
    expect(parse(value).errors).toEqual([
      { code: "number", row: 2, field: "amount" },
    ]);
  },
);
test("preserves signed CSV amounts and accepts nonbreaking space grouping", () => {
  const expected = { value: "-1234.50", errors: [] };
  expect(parse("-1.234,50")).toEqual(expected);
  expect(parse("-1\u00a0234,50", " ")).toEqual(expected);
});

function parseCommaGroupedAmount(amount: string) {
  return parseStatementImportCsv({
    currentAccount,
    format: {
      hasHeader: true,
      delimitersToGuess: [","],
      numberFormat: { decimalSeparator: ".", thousandsSeparator: "," },
      mappings: {
        date: { header: "Date" },
        amount: { mode: "signed", column: { header: "Amount" } },
        description: { header: "Description" },
      },
    },
    text: `Date,Amount,Description\n2026-02-03,"${amount}",Transfer`,
  });
}

test.each([
  ["12,34,567.89", "1234567.89"],
  ["1,234,567.89", "1234567.89"],
  ["1234567.89", "1234567.89"],
  [
    "-1,23,45,678.000000000000000000000000000001",
    "-12345678.000000000000000000000000000001",
  ],
])(
  "imports quoted comma-grouped and ungrouped amounts exactly (%s)",
  (amount, expected) => {
    const result = parseCommaGroupedAmount(amount);
    expect(result.errors).toEqual([]);
    expect(result.drafts[0].amount).toBe(expected);
  },
);

test.each(["0,001", "01,23,456.78", "1,234,56,789", "123,45,678", "1,23.45"])(
  "rejects malformed comma grouping in a quoted CSV amount (%s)",
  (amount) => {
    const result = parseCommaGroupedAmount(amount);
    expect(result.drafts).toEqual([]);
    expect(result.errors).toContainEqual({
      code: "number",
      row: 2,
      field: "amount",
    });
  },
);
