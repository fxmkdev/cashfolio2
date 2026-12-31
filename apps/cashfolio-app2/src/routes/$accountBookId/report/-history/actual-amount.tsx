import type { ConversionIssue } from "@/shared/reporting/period-display";
import { useTranslation } from "react-i18next";
import { AmountButton } from "../-amount";
import { formatHistoryActual } from "./summary";

export function ActualAmount({
  format,
  value,
  issue,
}: {
  format: Intl.NumberFormat;
  value: number;
  issue?: ConversionIssue;
}) {
  const { t } = useTranslation("reports");
  const detail = formatHistoryActual(value, issue, format, t);
  if (issue === "unavailable") return detail;
  return (
    <AmountButton detail={detail}>
      {formatHistoryActual(value, issue, format, t, true)}
    </AmountButton>
  );
}
