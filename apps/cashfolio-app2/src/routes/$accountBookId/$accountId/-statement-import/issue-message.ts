import type { TFunction } from "i18next";
import { csvFormatMessage } from "@/components/dialogs/csv-format-message";
import { transactionLimitMessage } from "@/components/dialogs/transaction-limit-message";
import type { NumberField, StatementIssue } from "./types";
function numberField(field: NumberField, t: TFunction<"mutation">) {
  switch (field) {
    case "amount":
      return t("csv:amount");
    case "original amount":
      return t("csv:original");
    case "debit":
      return t("csv:debit");
    case "credit":
      return t("csv:credit");
  }
}
export function statementIssueMessage(
  issue: StatementIssue,
  t: TFunction<"mutation">,
  locale: string,
) {
  switch (issue.code) {
    case "empty":
      return t("csv:empty");
    case "header":
      return t("csv:header");
    case "minimum":
      return t("csv:minimum", issue);
    case "ordered":
      return t("csv:ordered", issue);
    case "missingHeader":
      return t("csv:missingHeader", issue);
    case "shortRow":
      return t("csv:shortRow", issue);
    case "extraColumns":
      return t("csv:extraColumns", issue);
    case "decimalComma":
      return t("csv:decimalComma", issue);
    case "isoDate":
      return t("csv:isoDate", issue);
    case "zero":
      return t("csv:zero", issue);
    case "originalZero":
      return t("csv:originalZero", issue);
    case "originalRequired":
      return t("csv:originalRequired", issue);
    case "currencyRequired":
      return t("csv:currencyRequired", issue);
    case "currencyCode":
      return t("csv:currencyCode", issue);
    case "decimalNumber":
      return t("csv:decimalNumber", {
        row: issue.row,
        field: numberField(issue.field, t),
      });
    case "precision":
      return t("csv:precision", {
        row: issue.row,
        field: numberField(issue.field, t),
      });
    case "number":
      return t("csv:number", {
        row: issue.row,
        field: numberField(issue.field, t),
      });
    case "datePattern":
      return t("csv:datePattern", issue);
    case "both":
      return t("csv:both", issue);
    case "neither":
      return t("csv:neither", issue);
    case "size":
      return t("csv:size");
    case "read":
      return t("csv:read");
    case "quotes":
    case "delimiter":
    case "invalid": {
      const message =
        issue.code === "quotes"
          ? t("csv:quotes")
          : issue.code === "delimiter"
            ? t("csv:delimiter")
            : t("csv:invalid");
      return issue.row == null
        ? message
        : t("csv:atRow", { row: issue.row, message });
    }
    case "importLimit":
      return transactionLimitMessage(issue.limit, t, locale);
    default:
      return csvFormatMessage(issue, t);
  }
}
