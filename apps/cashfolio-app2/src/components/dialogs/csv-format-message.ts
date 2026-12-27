import type { TFunction } from "i18next";
import type { CsvFormatIssue } from "@/shared/statement-import-csv-format";
export function csvFormatMessage(
  issue: CsvFormatIssue,
  t: TFunction<"mutation">,
) {
  switch (issue.code) {
    case "formatObject":
      return t("csvFormat:formatObject");
    case "headerFlag":
      return t("csvFormat:headerFlag");
    case "delimiters":
      return t("csvFormat:delimiters");
    case "json":
      return t("csvFormat:json");
    case "columns":
      return t("csvFormat:columns");
    case "dateFormat":
      return t("csvFormat:dateFormat");
    case "numberFormat":
      return t("csvFormat:numberFormat");
    case "decimal":
      return t("csvFormat:decimal");
    case "thousands":
      return t("csvFormat:thousands");
    case "mappings":
      return t("csvFormat:mappings");
    case "amountMapping":
      return t("csvFormat:amountMapping");
    case "amountMode":
      return t("csvFormat:amountMode");
    case "descriptionMapping":
      return t("csvFormat:descriptionMapping");
    case "mappingRequired":
      return t("csvFormat:mappingRequired");
    case "index":
      return t("csvFormat:index");
    case "sides":
      return t("csvFormat:sides");
    case "separators":
      return t("csvFormat:separators");
    case "accountsOnly":
      return t("csvFormat:accountsOnly");
    case "reference":
      return t("csvFormat:reference", { path: issue.path });
    case "headerDisabled":
      return t("csvFormat:headerDisabled", { header: issue.header });
    default:
      return t("failed");
  }
}
