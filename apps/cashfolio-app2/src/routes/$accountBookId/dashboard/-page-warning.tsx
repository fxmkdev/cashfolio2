import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Alert } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import type { NetWorthReconciliationModel } from "./-net-worth/-net-worth-reconciliation";

export function getSkippedValuationWarning(
  skippedBookingsCount: number,
  t: TFunction<string>,
): string | null {
  if (skippedBookingsCount <= 0) {
    return null;
  }

  return t("reports:skippedValuations", { count: skippedBookingsCount });
}

export function getNetWorthReconciliationWarning(
  args: {
    reconciliation: NetWorthReconciliationModel | null;
    currencyFormatter: Intl.NumberFormat;
  },
  t: TFunction<string>,
): string | null {
  if (!args.reconciliation?.hasMismatch) {
    return null;
  }

  const baselineLabel =
    args.reconciliation.baselineSource === "previous-period"
      ? t("reports:previousNetWorth")
      : t("reports:openingNetWorth");

  return t("reports:mismatch", {
    current: args.currencyFormatter.format(args.reconciliation.currentNetWorth),
    expected: args.currencyFormatter.format(
      args.reconciliation.expectedNetWorth,
    ),
    baseline: baselineLabel,
    difference: args.currencyFormatter.format(args.reconciliation.difference),
  });
}

export function PeriodNetWorthReconciliationWarning(args: {
  reconciliation: NetWorthReconciliationModel | null;
  currencyFormatter: Intl.NumberFormat;
}) {
  const { t } = useTranslation("reports");

  const warning = getNetWorthReconciliationWarning(
    {
      reconciliation: args.reconciliation,
      currencyFormatter: args.currencyFormatter,
    },
    t,
  );
  if (!warning) {
    return null;
  }

  return (
    <Alert
      variant="light"
      color="yellow"
      icon={<IconAlertTriangle size={16} />}
      title={t("reports:netWorthMismatch")}
      data-testid="period-net-worth-reconciliation-warning"
    >
      {warning}
    </Alert>
  );
}

export function PeriodSkippedValuationWarning(args: {
  skippedBookingsCount: number;
  incompleteComparison?: boolean;
}) {
  const { t } = useTranslation("reports");

  const warning = getSkippedValuationWarning(args.skippedBookingsCount, t);
  if (!warning && !args.incompleteComparison) {
    return null;
  }

  return (
    <Alert
      variant="light"
      color="yellow"
      icon={<IconAlertTriangle size={16} />}
      title={t("reports:partialData")}
      data-testid="period-skipped-valuations-warning"
    >
      {warning && <div>{warning}</div>}
      {args.incompleteComparison && <div>{t("reports:partialComparison")}</div>}
    </Alert>
  );
}
