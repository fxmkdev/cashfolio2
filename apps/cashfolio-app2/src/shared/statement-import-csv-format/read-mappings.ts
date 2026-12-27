import type { CsvFormatIssue, CsvMappingPath } from "./types";
import {
  type StatementImportCsvMappings,
  type StatementImportCsvAmountMapping,
  type StatementImportCsvDescriptionMapping,
  type StatementImportCsvColumnRef,
} from "./types";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readOptionalMappings(
  value: unknown,
  errors: CsvFormatIssue[],
): StatementImportCsvMappings | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!isRecord(value)) {
    errors.push({ code: "mappings" });
    return undefined;
  }

  const date = readColumnRef(value.date, "mappings.date", errors);
  const amount = readAmountMapping(value.amount, errors);
  const originalAmount = readOptionalColumnRef(
    value.originalAmount,
    "mappings.originalAmount",
    errors,
  );
  const originalCurrency = readOptionalColumnRef(
    value.originalCurrency,
    "mappings.originalCurrency",
    errors,
  );
  const exchangeRate = readOptionalColumnRef(
    value.exchangeRate,
    "mappings.exchangeRate",
    errors,
  );
  const description = readOptionalDescriptionMapping(value.description, errors);

  if (date === undefined || amount === undefined) {
    return undefined;
  }

  return {
    date,
    amount,
    ...(originalAmount !== undefined ? { originalAmount } : undefined),
    ...(originalCurrency !== undefined ? { originalCurrency } : undefined),
    ...(exchangeRate !== undefined ? { exchangeRate } : undefined),
    ...(description !== undefined ? { description } : undefined),
  };
}

function readAmountMapping(
  value: unknown,
  errors: CsvFormatIssue[],
): StatementImportCsvAmountMapping | undefined {
  if (!isRecord(value)) {
    errors.push({ code: "amountMapping" });
    return undefined;
  }
  if (value.mode === "signed") {
    const column = readColumnRef(
      value.column,
      "mappings.amount.column",
      errors,
    );
    if (column === undefined) {
      return undefined;
    }
    return {
      mode: "signed",
      column,
      ...(typeof value.invertSign === "boolean"
        ? { invertSign: value.invertSign }
        : undefined),
    };
  }
  if (value.mode === "debit-credit") {
    return {
      mode: "debit-credit",
      ...(value.debitColumn !== undefined
        ? {
            debitColumn: readColumnRef(
              value.debitColumn,
              "mappings.amount.debitColumn",
              errors,
            ),
          }
        : undefined),
      ...(value.creditColumn !== undefined
        ? {
            creditColumn: readColumnRef(
              value.creditColumn,
              "mappings.amount.creditColumn",
              errors,
            ),
          }
        : undefined),
    };
  }

  errors.push({ code: "amountMode" });
  return undefined;
}

function readOptionalDescriptionMapping(
  value: unknown,
  errors: CsvFormatIssue[],
): StatementImportCsvDescriptionMapping | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (isRecord(value) && "columns" in value) {
    if (
      !Array.isArray(value.columns) ||
      value.columns.length === 0 ||
      (value.separator !== undefined && typeof value.separator !== "string")
    ) {
      errors.push({ code: "descriptionMapping" });
      return undefined;
    }
    const columns = value.columns
      .map((column) =>
        readColumnRef(column, "mappings.description.columns", errors),
      )
      .filter(
        (column): column is StatementImportCsvColumnRef => column !== undefined,
      );
    if (columns.length !== value.columns.length) {
      return undefined;
    }
    return {
      columns,
      ...(typeof value.separator === "string"
        ? { separator: value.separator }
        : undefined),
    };
  }

  return readColumnRef(value, "mappings.description", errors);
}

function readOptionalColumnRef(
  value: unknown,
  path: CsvMappingPath,
  errors: CsvFormatIssue[],
): StatementImportCsvColumnRef | undefined {
  return value === undefined ? undefined : readColumnRef(value, path, errors);
}

function readColumnRef(
  value: unknown,
  path: CsvMappingPath,
  errors: CsvFormatIssue[],
): StatementImportCsvColumnRef | undefined {
  if (typeof value === "number") {
    return value;
  }
  if (!isRecord(value)) {
    errors.push({ code: "reference", path });
    return undefined;
  }
  if (typeof value.index === "number") {
    return { index: value.index };
  }
  if (typeof value.header === "string" && value.header.trim()) {
    return { header: value.header };
  }

  errors.push({ code: "reference", path });
  return undefined;
}
