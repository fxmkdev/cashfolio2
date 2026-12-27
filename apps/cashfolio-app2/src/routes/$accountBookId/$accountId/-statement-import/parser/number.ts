import { normalizeUnsignedDecimalText } from "@/shared/units/decimal-text";
import { isBookingAmount } from "@/shared/transactions/booking-amount";
import type { StatementIssue, NumberField } from "../types";
import { type StatementImportCsvNumberFormat } from "@/shared/statement-import-csv-format";

export const STRICT_DECIMAL_PATTERN = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;

export function normalizeNumberValue(args: {
  value: string;
  field: NumberField;
  numberFormat: StatementImportCsvNumberFormat;
  sourceRowNumber: number;
  required: boolean;
}): { value: string; errors: StatementIssue[] } {
  const trimmed = args.value.trim();
  if (!trimmed && !args.required) {
    return { value: "", errors: [] };
  }

  const normalized = normalizeNumberText(trimmed, args.numberFormat);
  if (!normalized || !STRICT_DECIMAL_PATTERN.test(normalized)) {
    return {
      value: normalized ?? trimmed,
      errors: [
        { code: "number", row: args.sourceRowNumber, field: args.field },
      ],
    };
  }

  if (!isBookingAmount(normalized)) {
    return {
      value: normalized,
      errors: [
        { code: "precision", row: args.sourceRowNumber, field: args.field },
      ],
    };
  }

  return { value: normalized, errors: [] };
}

function normalizeNumberText(
  value: string,
  format: StatementImportCsvNumberFormat,
): string | null {
  const negative = value.startsWith("-");
  const unsigned = normalizeUnsignedDecimalText(
    toAbsoluteCanonicalNumberText(value).replace(/[\u00a0\u202f]/g, " "),
    {
      decimalSeparator: format.decimalSeparator,
      thousandSeparator: format.thousandsSeparator,
    },
  );
  return negative && unsigned !== null ? `-${unsigned}` : unsigned;
}

export function toAbsoluteCanonicalNumberText(value: string): string {
  return value.startsWith("-") ? value.slice(1) : value;
}

export function negateCanonicalNumberText(value: string): string {
  const absoluteValue = toAbsoluteCanonicalNumberText(value);
  return !/[1-9]/.test(absoluteValue) ? "0" : `-${absoluteValue}`;
}

export function invertCanonicalNumberText(value: string): string {
  return value.startsWith("-")
    ? toAbsoluteCanonicalNumberText(value)
    : negateCanonicalNumberText(value);
}
