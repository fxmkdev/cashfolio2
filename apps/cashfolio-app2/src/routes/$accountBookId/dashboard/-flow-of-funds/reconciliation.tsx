import { useTranslation } from "react-i18next";
import { Alert, Paper, Text } from "@mantine/core";
import type { FundSummary, FundScope } from "@/shared/reporting/flow-of-funds";
import styles from "./reconciliation.module.css";
export function Reconciliation({
  data,
  format,
}: {
  data: FundSummary;
  format: Intl.NumberFormat;
}) {
  const { t } = useTranslation("reports");

  const steps = [
    [t("reports:openingBalance"), data.opening, ""],
    [t("reports:inflows"), data.inflows, "+"],
    [t("reports:outflows"), data.outflows, "−"],
    [t("reports:afterFlow"), data.afterFlow, "="],
    [t("reports:gainsLosses"), data.valuation, "+"],
    [t("reports:closingBalance"), data.closing, "="],
  ] as const;
  return (
    <Paper withBorder radius="md" className={styles.panel}>
      <dl className={styles.headlines}>
        {(
          [
            [t("reports:netFlow"), data.movement],
            [t("reports:change"), data.change],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <Text component="dt" size="sm" c="dimmed">
              {label}
            </Text>
            <Text
              component="dd"
              m={0}
              size="xl"
              fw={700}
              c={
                value < 0
                  ? "light-dark(var(--mantine-color-red-8), var(--mantine-color-red-4))"
                  : value > 0
                    ? "light-dark(var(--mantine-color-green-9), var(--mantine-color-green-4))"
                    : undefined
              }
            >
              {value > 0 ? "+" : ""}
              {format.format(value)}
            </Text>
          </div>
        ))}
      </dl>
      <dl className={styles.steps}>
        {steps.map(([label, value, operator]) => (
          <div key={label} className={styles.step}>
            <Text
              component="dt"
              size="xs"
              fw={500}
              c={
                label === t("reports:gainsLosses")
                  ? "var(--mantine-color-violet-text)"
                  : "dimmed"
              }
            >
              {operator && (
                <span className={styles.operator} aria-hidden>
                  {operator}
                </span>
              )}
              {label}
            </Text>
            <Text
              component="dd"
              m={0}
              size="sm"
              fw={operator === "=" ? 700 : 500}
              c={
                label === t("reports:gainsLosses")
                  ? "var(--mantine-color-violet-text)"
                  : undefined
              }
            >
              {format.format(value)}
            </Text>
          </div>
        ))}
      </dl>
    </Paper>
  );
}

export function ReconciliationNotes({
  scope,
  data,
  format,
}: {
  scope: FundScope;
  data: FundSummary;
  format: Intl.NumberFormat;
}) {
  const { t } = useTranslation("reports");

  return (
    <>
      {scope === "cash" && (
        <Text size="sm" c="dimmed">
          {t("reports:cashHelp")}
        </Text>
      )}
      {data.estimated && (
        <Text size="sm" c="dimmed">
          {t("reports:estimatedHelp")}
        </Text>
      )}
      {(data.partial ||
        !!data.difference ||
        !!data.sourceDifference ||
        !!data.allocationDifference) && (
        <Alert
          color="yellow"
          title={
            data.partial ? t("reports:partialData") : t("reports:differences")
          }
        >
          {data.partial && (
            <Text size="sm">{t("reports:incompleteTotals")}</Text>
          )}
          {!!data.difference && (
            <Text size="sm">
              {t("reports:closingGap", {
                amount: format.format(data.difference),
              })}
            </Text>
          )}
          {!!data.sourceDifference && (
            <Text size="sm">
              {t("reports:netGap", {
                amount: format.format(data.sourceDifference),
              })}
            </Text>
          )}
          {!!data.allocationDifference && (
            <Text size="sm">
              {t("reports:movementGap", {
                amount: format.format(data.allocationDifference),
              })}
            </Text>
          )}
          <Text size="sm">{t("reports:rounding")}</Text>
        </Alert>
      )}
    </>
  );
}
