export const STATEMENT_IMPORT_CSV_HEADERS = [
  "date",
  "amount",
  "original amount",
  "original currency",
  "exchange rate",
  "description",
] as const;

export type StatementImportCsvHeader =
  (typeof STATEMENT_IMPORT_CSV_HEADERS)[number];

export type StatementImportCsvColumnRef =
  number | { index: number } | { header: string };

export type StatementImportCsvDateFormat =
  "yyyy-MM-dd" | "dd.MM.yyyy" | "MM/dd/yyyy";

export type StatementImportCsvNumberFormat = {
  decimalSeparator: "." | ",";
  thousandsSeparator?: "." | "," | "'" | " ";
};

export type StatementImportCsvAmountMapping =
  | {
      mode: "signed";
      column: StatementImportCsvColumnRef;
      invertSign?: boolean;
    }
  | {
      mode: "debit-credit";
      debitColumn?: StatementImportCsvColumnRef;
      creditColumn?: StatementImportCsvColumnRef;
    };

export type StatementImportCsvDescriptionMapping =
  | StatementImportCsvColumnRef
  | {
      columns: readonly StatementImportCsvColumnRef[];
      separator?: string;
    };

export type StatementImportCsvMappings = {
  date: StatementImportCsvColumnRef;
  amount: StatementImportCsvAmountMapping;
  originalAmount?: StatementImportCsvColumnRef;
  originalCurrency?: StatementImportCsvColumnRef;
  exchangeRate?: StatementImportCsvColumnRef;
  description?: StatementImportCsvDescriptionMapping;
};

export type StatementImportCsvFormat = {
  hasHeader: boolean;
  delimitersToGuess: readonly string[];
  columns?: readonly StatementImportCsvHeader[];
  mappings?: StatementImportCsvMappings;
  dateFormat?: StatementImportCsvDateFormat;
  numberFormat?: StatementImportCsvNumberFormat;
};

export type NormalizedStatementImportCsvFormat = {
  hasHeader: boolean;
  delimitersToGuess: readonly string[];
  mappings: StatementImportCsvMappings;
  dateFormat: StatementImportCsvDateFormat;
  numberFormat: StatementImportCsvNumberFormat;
  orderedColumns: readonly StatementImportCsvHeader[] | null;
};

export type HeaderIndex = Map<string, number>;

export type ReadFormatResult = {
  format: StatementImportCsvFormat | null;
  errors: CsvFormatIssue[];
};

const formatIssueCodes = [
  "formatObject",
  "headerFlag",
  "delimiters",
  "json",
  "columns",
  "dateFormat",
  "numberFormat",
  "decimal",
  "thousands",
  "mappings",
  "amountMapping",
  "amountMode",
  "descriptionMapping",
  "mappingRequired",
  "index",
  "sides",
  "separators",
  "accountsOnly",
] as const;

const mappingPaths = [
  "mappings.date",
  "mappings.amount.column",
  "mappings.amount.debitColumn",
  "mappings.amount.creditColumn",
  "mappings.originalAmount",
  "mappings.originalCurrency",
  "mappings.exchangeRate",
  "mappings.description",
  "mappings.description.columns",
] as const;
export type CsvMappingPath = (typeof mappingPaths)[number];

export type CsvFormatIssue =
  | { code: (typeof formatIssueCodes)[number] }
  | { code: "reference"; path: CsvMappingPath }
  | { code: "headerDisabled"; header: string };

export type CsvShapeIssue =
  | { code: "ordered"; minimum: number; columns: string }
  | { code: "minimum"; minimum: number }
  | { code: "missingHeader"; header: string };

export function csvFormatFailure(issue: CsvFormatIssue) {
  return { code: "statementImportFormat", issue } as const;
}

export function isCsvFormatIssue(issue: unknown): issue is CsvFormatIssue {
  if (typeof issue !== "object" || !issue || !("code" in issue)) return false;
  switch (issue.code) {
    case "reference":
      return (
        "path" in issue && mappingPaths.some((path) => path === issue.path)
      );
    case "headerDisabled":
      return "header" in issue && typeof issue.header === "string";
    default:
      return formatIssueCodes.some((code) => code === issue.code);
  }
}
