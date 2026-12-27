import Papa from "papaparse";
import { createStatementImportDraft } from "../draft";
import {
  type CurrentAccountForStatementImport,
  type StatementImportDraft,
  type StatementImportParseResult,
  type StatementIssue,
} from "../types";
import { type StatementImportCsvFormat } from "@/shared/statement-import-csv-format";
import {
  collectColumnRefs,
  createHeaderIndex,
  getColumnValue,
  getMinimumColumnCount,
  getMissingCsvShapeIssue,
  normalizeStatementImportCsvFormat,
  shouldRejectLikelyHeaderlessFirstRow,
  validateMappedHeaders,
  type HeaderIndex,
  type NormalizedStatementImportCsvFormat,
} from "./format";
import {
  isLikelyHeaderlessDataRow,
  toStatementImportCsvRow,
} from "./normalize";
import { validateCsvRow, validateCsvRowShape } from "./validate";

type ParsedCsvDataRow = {
  row: string[];
  sourceRowNumber: number;
};

export function parseStatementImportCsv(args: {
  text: string;
  currentAccount: CurrentAccountForStatementImport;
  format: StatementImportCsvFormat;
}): StatementImportParseResult {
  const formatResult = normalizeStatementImportCsvFormat(args.format);
  if (formatResult.errors.length > 0) {
    return { drafts: [], errors: formatResult.errors };
  }

  const format = formatResult.format;
  const minimumColumnCount = getMinimumColumnCount(format);
  const parsed = parseCsvText(args.text, format);
  const errors = getParseErrors(parsed.errors);
  const firstRow = parsed.data[0]?.row;
  if (!firstRow) {
    errors.unshift(getMissingCsvShapeIssue(format, minimumColumnCount));
    return { drafts: [], errors };
  }

  const headerResult = getHeaderResult({
    firstRow,
    format,
    minimumColumnCount,
  });
  if (headerResult.errors.length > 0) {
    return { drafts: [], errors: [...errors, ...headerResult.errors] };
  }

  const dataRows = format.hasHeader ? parsed.data.slice(1) : parsed.data;
  const rows = dataRows.filter(({ row }) =>
    rowHasMappedValues(
      row,
      format,
      headerResult.headerIndex,
      minimumColumnCount,
    ),
  );
  if (rows.length === 0) {
    errors.push({ code: "empty" });
  }

  const drafts = parseDrafts({
    rows,
    format,
    headerRow: headerResult.headerRow,
    headerIndex: headerResult.headerIndex,
    delimiter: parsed.delimiter,
    minimumColumnCount,
    currentAccount: args.currentAccount,
    errors,
  });

  return errors.length > 0 ? { drafts: [], errors } : { drafts, errors: [] };
}

function parseCsvText(
  text: string,
  format: NormalizedStatementImportCsvFormat,
) {
  // Let Papa ignore blank records when guessing the delimiter, but keep them
  // in the full parse until we have assigned the original CSV row numbers.
  const preview = Papa.parse<string[]>(text, {
    preview: 1,
    delimitersToGuess: [...format.delimitersToGuess],
    skipEmptyLines: "greedy",
  });
  const delimiter = preview.meta.delimiter;
  const parsed = Papa.parse<string[]>(text, { delimiter });
  const data: ParsedCsvDataRow[] = [];
  parsed.data.forEach((row, index) => {
    if (row.some((cell) => cell.trim() !== "")) {
      data.push({ row, sourceRowNumber: index + 1 });
    }
  });
  const errors = [
    ...preview.errors.filter((error) => error.code === "UndetectableDelimiter"),
    ...parsed.errors,
  ];
  return { data, delimiter, errors };
}

function getParseErrors(errors: Papa.ParseError[]): StatementIssue[] {
  return errors.map(({ code, row }) => ({
    code:
      code === "MissingQuotes" || code === "InvalidQuotes"
        ? "quotes"
        : code === "UndetectableDelimiter"
          ? "delimiter"
          : "invalid",
    row: row == null ? undefined : row + 1,
  }));
}

function getHeaderResult(args: {
  firstRow: string[];
  format: NormalizedStatementImportCsvFormat;
  minimumColumnCount: number;
}): {
  headerRow: string[] | undefined;
  headerIndex: HeaderIndex | undefined;
  errors: StatementIssue[];
} {
  const { firstRow, format, minimumColumnCount } = args;
  if (!format.hasHeader) {
    return {
      headerRow: undefined,
      headerIndex: undefined,
      errors:
        firstRow.length < minimumColumnCount
          ? [getMissingCsvShapeIssue(format, minimumColumnCount)]
          : [],
    };
  }

  if (firstRow.length < minimumColumnCount) {
    return {
      headerRow: firstRow,
      headerIndex: undefined,
      errors: [getMissingCsvShapeIssue(format, minimumColumnCount)],
    };
  }
  if (
    shouldRejectLikelyHeaderlessFirstRow(format) &&
    isLikelyHeaderlessDataRow(firstRow, format, undefined)
  ) {
    return {
      headerRow: firstRow,
      headerIndex: undefined,
      errors: [{ code: "header" }],
    };
  }

  const headerIndex = createHeaderIndex(firstRow);
  return {
    headerRow: firstRow,
    headerIndex,
    errors: validateMappedHeaders(format, headerIndex),
  };
}

function rowHasMappedValues(
  row: string[],
  format: NormalizedStatementImportCsvFormat,
  headerIndex: HeaderIndex | undefined,
  minimumColumnCount: number,
): boolean {
  if (format.orderedColumns) {
    return row
      .slice(0, minimumColumnCount)
      .some((value) => value?.trim() !== "");
  }

  return collectColumnRefs(format.mappings).some(
    (ref) => getColumnValue(row, ref, headerIndex).trim() !== "",
  );
}

function parseDrafts(args: {
  rows: ParsedCsvDataRow[];
  format: NormalizedStatementImportCsvFormat;
  headerRow: string[] | undefined;
  headerIndex: HeaderIndex | undefined;
  delimiter: string;
  minimumColumnCount: number;
  currentAccount: CurrentAccountForStatementImport;
  errors: StatementIssue[];
}): StatementImportDraft[] {
  const drafts: StatementImportDraft[] = [];
  args.rows.forEach(({ row, sourceRowNumber }) => {
    const rowShapeErrors = validateCsvRowShape({
      row,
      headerColumnCount: args.headerRow?.length,
      headerIndex: args.headerIndex,
      delimiter: args.delimiter,
      format: args.format,
      minimumColumnCount: args.minimumColumnCount,
      sourceRowNumber,
    });
    if (rowShapeErrors.length > 0) {
      args.errors.push(...rowShapeErrors);
      return;
    }

    const csvRowResult = toStatementImportCsvRow({
      row,
      format: args.format,
      headerIndex: args.headerIndex,
      sourceRowNumber,
    });
    if (csvRowResult.errors.length > 0) {
      args.errors.push(...csvRowResult.errors);
      return;
    }

    const rowErrors = validateCsvRow(csvRowResult.row, sourceRowNumber);
    if (rowErrors.length > 0) {
      args.errors.push(...rowErrors);
      return;
    }

    drafts.push(
      createStatementImportDraft({
        row: csvRowResult.row,
        sourceRowNumber,
        currentAccount: args.currentAccount,
      }),
    );
  });

  return drafts;
}
