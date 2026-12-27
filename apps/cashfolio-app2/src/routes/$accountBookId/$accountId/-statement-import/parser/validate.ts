import { isBookingAmount } from "@/shared/transactions/booking-amount";
import type { StatementIssue, NumberField } from "../types";
import { parseUtcDayDate } from "@/shared/date";
import { type StatementImportCsvRow } from "../types";
import {
  isMultiColumnDescriptionMapping,
  resolveColumnIndex,
  type HeaderIndex,
  type NormalizedStatementImportCsvFormat,
} from "./format";

import { STRICT_DECIMAL_PATTERN } from "./number";
const CURRENCY_PATTERN = /^[A-Z]{3}$/;

export function validateCsvRowShape(args: {
  row: string[];
  headerColumnCount: number | undefined;
  headerIndex: HeaderIndex | undefined;
  delimiter: string;
  format: NormalizedStatementImportCsvFormat;
  minimumColumnCount: number;
  sourceRowNumber: number;
}): StatementIssue[] {
  const errors: StatementIssue[] = [];
  if (args.row.length < args.minimumColumnCount) {
    errors.push({
      code: "shortRow",
      row: args.sourceRowNumber,
      minimum: args.minimumColumnCount,
    });
  }
  if (
    args.headerColumnCount != null &&
    args.row.length > args.headerColumnCount
  ) {
    errors.push({ code: "extraColumns", row: args.sourceRowNumber });
  }
  if (
    args.delimiter === "," &&
    args.row.length > args.minimumColumnCount &&
    isLikelyShiftedByUnquotedExchangeRateDecimalComma(
      args.row,
      args.format,
      args.headerIndex,
    )
  ) {
    errors.push({ code: "decimalComma", row: args.sourceRowNumber });
  }

  return errors;
}

function isLikelyShiftedByUnquotedExchangeRateDecimalComma(
  row: string[],
  format: NormalizedStatementImportCsvFormat,
  headerIndex: HeaderIndex | undefined,
): boolean {
  const exchangeRateColumnIndex = resolveColumnIndex(
    format.mappings.exchangeRate ?? -1,
    headerIndex,
  );
  const descriptionMapping = format.mappings.description ?? -1;
  const descriptionColumnIndex = isMultiColumnDescriptionMapping(
    descriptionMapping,
  )
    ? -1
    : resolveColumnIndex(descriptionMapping, headerIndex);
  if (
    exchangeRateColumnIndex === -1 ||
    descriptionColumnIndex === -1 ||
    exchangeRateColumnIndex + 1 !== descriptionColumnIndex
  ) {
    return false;
  }

  const exchangeRateIntegerPart = row[exchangeRateColumnIndex]?.trim() ?? "";
  const shiftedDecimalPart = row[descriptionColumnIndex]?.trim() ?? "";
  const displacedDescription = row[descriptionColumnIndex + 1]?.trim() ?? "";
  return (
    /^\d+$/.test(exchangeRateIntegerPart) &&
    /^\d+$/.test(shiftedDecimalPart) &&
    displacedDescription !== ""
  );
}

export function validateCsvRow(
  row: StatementImportCsvRow,
  sourceRowNumber: number,
): StatementIssue[] {
  const errors: StatementIssue[] = [];
  const date = parseUtcDayDate(row.date?.trim() ?? "");
  if (!date) {
    errors.push({ code: "isoDate", row: sourceRowNumber });
  }

  const amount = validateStrictNumber(row.amount, "amount", sourceRowNumber);
  const originalAmount = validateStrictNumber(
    row["original amount"],
    "original amount",
    sourceRowNumber,
    { required: false },
  );
  errors.push(...amount, ...originalAmount);

  if (!amount.length && !/[1-9]/.test(row.amount)) {
    errors.push({ code: "zero", row: sourceRowNumber });
  }
  const hasOriginalAmount = row["original amount"].trim() !== "";
  const hasOriginalCurrency = row["original currency"].trim() !== "";
  if (
    hasOriginalAmount &&
    !originalAmount.length &&
    !/[1-9]/.test(row["original amount"])
  ) {
    errors.push({ code: "originalZero", row: sourceRowNumber });
  }
  if (!hasOriginalAmount && hasOriginalCurrency) {
    errors.push({ code: "originalRequired", row: sourceRowNumber });
  }
  if (hasOriginalAmount && !hasOriginalCurrency) {
    errors.push({ code: "currencyRequired", row: sourceRowNumber });
  }
  if (
    row["original currency"].trim() !== "" &&
    !CURRENCY_PATTERN.test(row["original currency"].trim())
  ) {
    errors.push({ code: "currencyCode", row: sourceRowNumber });
  }

  return errors;
}

function validateStrictNumber(
  value: string | undefined,
  field: NumberField,
  sourceRowNumber: number,
  options?: { required?: boolean },
): StatementIssue[] {
  const required = options?.required ?? true;
  const trimmed = value?.trim() ?? "";
  if (!trimmed && !required) {
    return [];
  }
  if (!trimmed || !STRICT_DECIMAL_PATTERN.test(trimmed)) {
    return [{ code: "decimalNumber", row: sourceRowNumber, field: field }];
  }

  if (!isBookingAmount(trimmed)) {
    return [{ code: "precision", row: sourceRowNumber, field: field }];
  }

  return [];
}
