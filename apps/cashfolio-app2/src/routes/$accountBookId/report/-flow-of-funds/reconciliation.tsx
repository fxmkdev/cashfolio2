import { Alert, Divider, Group, Paper, Stack, Text } from "@mantine/core";
import type { FundSummary, FundScope } from "@/shared/reporting/flow-of-funds";
export function Reconciliation({
  data,
  format,
}: {
  data: FundSummary;
  format: Intl.NumberFormat;
}) {
  const line = (
    label: string,
    amount: number,
    highlight = false,
    violet = false,
  ) => (
    <Group justify="space-between" gap={4} c={violet ? "violet" : undefined}>
      <Text size="sm" fw={highlight ? 600 : 400}>
        {label}
      </Text>
      <Text
        size="sm"
        fw={highlight ? 600 : 500}
        style={{ fontVariantNumeric: "tabular-nums" }}
      >
        {format.format(amount)}
      </Text>
    </Group>
  );
  return (
    <Stack gap="sm">
      <Paper withBorder radius="md" p="md">
        <Stack gap="sm">
          {(
            [
              ["Net Flow", data.movement],
              ["Total Change", data.change],
            ] as const
          ).map(([label, amount]) => (
            <div key={label}>
              <Text size="sm" c="dimmed">
                {label}
              </Text>
              <Text
                fw={700}
                size="xl"
                c={amount < 0 ? "red" : amount > 0 ? "green" : undefined}
              >
                {format.format(amount)}
              </Text>
            </div>
          ))}
        </Stack>
      </Paper>
      {line("Opening Balance", data.opening)}
      {line("+ Inflows", data.inflows)}
      {line("− Outflows", data.outflows)}
      <Divider />
      {line("Balance After Flow", data.afterFlow, true)}
      {line("+ Gains/Losses", data.valuation, false, true)}
      <Divider />
      {line("Closing Balance", data.closing, true)}
    </Stack>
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
