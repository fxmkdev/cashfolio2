import type { TransactionLimit } from "@/shared/resources/resource-limits";
import type {
  CsvFormatIssue,
  CsvShapeIssue,
} from "@/shared/statement-import-csv-format";
import type { BookingUnitFieldsSource } from "@/shared/transactions/booking-unit-fields";
import type { StatementImportCsvHeader } from "@/shared/statement-import-csv-format";
import type { TransactionMutationValues } from "@/shared/transactions/transaction-input";

export type StatementImportCsvRow = Record<StatementImportCsvHeader, string>;

export type CurrentAccountForStatementImport = {
  id: string;
} & BookingUnitFieldsSource;

export type StatementImportDraft = {
  id: string;
  sourceRowNumber: number;
  currentAccountId: string;
  ignored: boolean;
  matchedExistingBooking?: { id: string; transactionId: string };
  date: string;
  amount: string;
  originalAmount: string | undefined;
  originalCurrency: string | undefined;
  counterAccountId: string;
  description: string;
  transaction: TransactionMutationValues;
};

export type StatementImportDraftStatus =
  | {
      kind: "ignored";
      label: string;
      color: "gray";
      message: string;
    }
  | {
      kind: "ready";
      label: string;
      color: "green";
      message: null;
    }
  | {
      kind: "needs-edit";
      label: string;
      color: "yellow";
      message: string;
    }
  | {
      kind: "error";
      label: string;
      color: "red";
      message: string;
    };

export type StatementImportParseResult = {
  drafts: StatementImportDraft[];
  errors: StatementIssue[];
};

export type NumberField = "amount" | "original amount" | "debit" | "credit";
export type StatementIssue =
  | CsvFormatIssue
  | CsvShapeIssue
  | { code: "empty" | "header" | "size" | "read" }
  | { code: "quotes" | "delimiter" | "invalid"; row?: number }
  | { code: "shortRow"; row: number; minimum: number }
  | {
      code:
        | "extraColumns"
        | "decimalComma"
        | "isoDate"
        | "zero"
        | "originalZero"
        | "originalRequired"
        | "currencyRequired"
        | "currencyCode"
        | "both"
        | "neither";
      row: number;
    }
  | {
      code: "decimalNumber" | "precision" | "number";
      row: number;
      field: NumberField;
    }
  | { code: "datePattern"; row: number; pattern: string }
  | {
      code: "importLimit";
      limit: TransactionLimit;
    };
