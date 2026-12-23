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
  const steps = [
    ["Opening Balance", data.opening, ""],
    ["Inflows", data.inflows, "+"],
    ["Outflows", data.outflows, "−"],
    ["Balance After Flow", data.afterFlow, "="],
    ["Gains/Losses", data.valuation, "+"],
    ["Closing Balance", data.closing, "="],
  ] as const;
  return (
    <Paper withBorder radius="md" className={styles.panel}>
      <dl className={styles.headlines}>
        {(
          [
            ["Net Flow", data.movement],
            ["Total Change", data.change],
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
                label === "Gains/Losses"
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
                label === "Gains/Losses"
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
  return (
    <>
      {scope === "cash" && (
        <Text size="sm" c="dimmed">
          Cash includes transfers in transit between cash accounts. External
          flows use the cash posting date.
        </Text>
      )}
      {data.estimated && (
        <Text size="sm" c="dimmed">
          Some split amounts are estimated from the relative values of the
          bookings.
        </Text>
      )}
      {(data.partial ||
        !!data.difference ||
        !!data.sourceDifference ||
        !!data.allocationDifference) && (
        <Alert
          color="yellow"
          title={data.partial ? "Partial Data" : "Reconciliation Differences"}
        >
          {data.partial && (
            <Text size="sm">
              Some values are unavailable. Totals may be incomplete.
            </Text>
          )}
          {!!data.difference && (
            <Text size="sm">
              Closing balance differs from opening balance plus total change by{" "}
              {format.format(data.difference)}.
            </Text>
          )}
          {!!data.sourceDifference && (
            <Text size="sm">
              Inflows minus outflows differ from Net Flow by{" "}
              {format.format(data.sourceDifference)}.
            </Text>
          )}
          {!!data.allocationDifference && (
            <Text size="sm">
              Account movements differ from Net Flow by{" "}
              {format.format(data.allocationDifference)}.
            </Text>
          )}
          <Text size="sm">Amounts are rounded independently.</Text>
        </Alert>
      )}
    </>
  );
}
