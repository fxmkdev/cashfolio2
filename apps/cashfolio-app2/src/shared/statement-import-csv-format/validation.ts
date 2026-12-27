import type { CsvFormatIssue } from "./types";
import {
  type StatementImportCsvMappings,
  type StatementImportCsvNumberFormat,
} from "./types";
import { collectColumnRefs, isHeaderRef, getColumnRefIndex } from "./columns";

export function validateMappings(
  mappings: StatementImportCsvMappings,
  hasHeader: boolean,
): CsvFormatIssue[] {
  const errors: CsvFormatIssue[] = [];
  const refs = collectColumnRefs(mappings);
  refs.forEach((ref) => {
    if (isHeaderRef(ref) && !hasHeader) {
      errors.push({ code: "headerDisabled", header: ref.header });
    }
    const index = getColumnRefIndex(ref);
    if (index != null && (!Number.isInteger(index) || index < 0)) {
      errors.push({ code: "index" });
    }
  });

  if (
    mappings.amount.mode === "debit-credit" &&
    mappings.amount.debitColumn == null &&
    mappings.amount.creditColumn == null
  ) {
    errors.push({ code: "sides" });
  }

  return errors;
}

export function validateNumberFormat(
  numberFormat: StatementImportCsvNumberFormat,
): CsvFormatIssue[] {
  if (
    numberFormat.thousandsSeparator != null &&
    numberFormat.decimalSeparator === numberFormat.thousandsSeparator
  ) {
    return [{ code: "separators" }];
  }

  return [];
}
