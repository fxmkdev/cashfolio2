import { describe, expect, test } from "vitest";
import {
  parseStatementImportCsvFormatJson,
  readStatementImportCsvFormat,
} from "./statement-import-csv-format";

describe("statement import CSV format validation", () => {
  test("accepts valid header-mapped formats", () => {
    const result = readStatementImportCsvFormat({
      hasHeader: true,
      delimitersToGuess: [";"],
      dateFormat: "dd.MM.yyyy",
      numberFormat: {
        decimalSeparator: ",",
        thousandsSeparator: "'",
      },
      mappings: {
        date: { header: "Date" },
        amount: { mode: "signed", column: { header: "Amount" } },
        description: { header: "Description" },
      },
    });

    expect(result.errors).toEqual([]);
    expect(result.format).toMatchObject({
      hasHeader: true,
      delimitersToGuess: [";"],
      dateFormat: "dd.MM.yyyy",
    });
  });

  test("preserves zero-valued column references", () => {
    const result = readStatementImportCsvFormat({
      hasHeader: false,
      delimitersToGuess: [","],
      mappings: {
        date: 0,
        amount: { mode: "signed", column: 0 },
        description: { columns: [0, 2] },
      },
    });

    expect(result.errors).toEqual([]);
    expect(result.format).toMatchObject({
      mappings: {
        date: 0,
        amount: { mode: "signed", column: 0 },
        description: { columns: [0, 2] },
      },
    });
  });

  test("rejects invalid JSON text", () => {
    const result = parseStatementImportCsvFormatJson("{not-json");

    expect(result.format).toBeNull();
    expect(result.errors).toContainEqual({ code: "json" });
  });

  test("rejects invalid format shape", () => {
    const result = readStatementImportCsvFormat({
      hasHeader: "yes",
      delimitersToGuess: [],
      columns: ["date", "unsupported"],
    });

    expect(result.format).toBeNull();
    expect(result.errors).toEqual(
      expect.arrayContaining([
        { code: "headerFlag" },
        { code: "delimiters" },
        { code: "columns" },
      ]),
    );
  });

  test("rejects empty delimiters", () => {
    const result = readStatementImportCsvFormat({
      hasHeader: true,
      delimitersToGuess: [""],
      columns: ["date", "amount", "description"],
    });

    expect(result.format).toBeNull();
    expect(result.errors).toContainEqual({ code: "delimiters" });
  });

  test("rejects identical decimal and thousands separators", () => {
    const result = readStatementImportCsvFormat({
      hasHeader: true,
      delimitersToGuess: [","],
      numberFormat: {
        decimalSeparator: ",",
        thousandsSeparator: ",",
      },
      columns: ["date", "amount", "description"],
    });

    expect(result.format).toBeNull();
    expect(result.errors).toContainEqual({ code: "separators" });
  });

  test("rejects header refs when hasHeader is false", () => {
    const result = readStatementImportCsvFormat({
      hasHeader: false,
      delimitersToGuess: [","],
      mappings: {
        date: { header: "Date" },
        amount: { mode: "signed", column: 1 },
      },
    });

    expect(result.format).toBeNull();
    expect(result.errors).toContainEqual({
      code: "headerDisabled",
      header: "Date",
    });
  });
});
