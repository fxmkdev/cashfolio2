import { useState } from "react";
import {
  Alert,
  Anchor,
  Button,
  Card,
  Divider,
  Grid,
  Group,
  Paper,
  SegmentedControl,
  Stack,
  Switch,
  Text,
  Title,
} from "@mantine/core";
import { useSessionStorage } from "@mantine/hooks";
import { IconArrowUp } from "@tabler/icons-react";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import type {
  FlowOfFunds,
  LoadFundTransactions,
  FundNode,
  FundScope,
  FundSummary,
  FundDetailQuery,
} from "@/shared/reporting/flow-of-funds";
import type { ReportingGrouping } from "@/shared/reporting/reporting-grouping";
import { buildRibbons, drill } from "./chart-model";
import { SourcesChart, AllocationChart } from "./charts";
import { FundTable, FundTransactions } from "./tables";

type State = {
  scope: FundScope;
  allocation: boolean;
  table: boolean;
  valuations: boolean;
  paths: Record<string, string[]>;
};
const defaults: State = {
  scope: "all",
  allocation: false,
  table: false,
  valuations: true,
  paths: {},
};
function deserialize(raw?: string): State {
  try {
    const parsed = JSON.parse(raw ?? "null") as Partial<State> | null;
    if (!parsed) return defaults;
    const paths = Object.fromEntries(
      Object.entries(parsed.paths ?? {}).filter(
        ([, p]) => Array.isArray(p) && p.every((v) => typeof v === "string"),
      ),
    );
    return {
      scope: parsed.scope === "cash" ? "cash" : "all",
      allocation: parsed.allocation === true,
      table: parsed.table === true,
      valuations: parsed.valuations !== false,
      paths,
    };
  } catch {
    return defaults;
  }
}

function Reconciliation({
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
type Props = {
  accountBookId: string;
  period: string;
  funds: FlowOfFunds;
  hasCash: boolean;
  currency: string;
  grouping: ReportingGrouping;
  colors: DashboardChartThemeColors;
  violet: string;
  format: Intl.NumberFormat;
  onLedger: (id: string) => void;
  onValuation?: (id: string) => void;
  load?: LoadFundTransactions;
  onTransaction?: (id: string, date: string) => void;
};
export function FlowOfFundsCard({
  accountBookId,
  period,
  funds,
  hasCash,
  currency,
  grouping,
  colors,
  violet,
  format,
  onLedger,
  onValuation,
  load,
  onTransaction,
}: Props) {
  const key = "cashfolio:flowOfFunds:" + accountBookId;
  const [state, setState] = useSessionStorage<State>({
    key,
    defaultValue: defaults,
    deserialize,
  });
  const { scope, table, allocation, valuations, paths } = state;
  const [details, setDetails] = useState<{
    kind: FundDetailQuery["kind"];
    accountId: string;
    title: string;
  } | null>(null);
  const update = (next: Partial<State>) =>
    setState((prev) => ({ ...prev, ...next }));
  const data = funds[scope];
  const scopeName = scope === "all" ? "All Funds" : "Cash";
  const nodes = allocation ? data.allocation[grouping] : data.sources;
  const storageKey =
    key + ":" + scope + ":" + (allocation ? grouping : "sources");
  const path = (side: string) => paths[scope + ":" + side] ?? [];
  const setPath = (side: string, value: string[]) =>
    update({ paths: { ...paths, [scope + ":" + side]: value } });
  const allocationDrill = drill(nodes, path(grouping));
  const ribbons = buildRibbons(data, valuations, {
    inflows: path("inflows"),
    outflows: path("outflows"),
  });
  const open = (node: FundNode, valuation: boolean) => {
    const target = node.target;
    if (!target) return;
    if (
      (valuation || target.kind === "valuation") &&
      scope === "all" &&
      target.kind !== "clearing"
    ) {
      onValuation?.(target.accountId);
      return;
    }
    if (target.kind === "ledger" && !valuation) {
      onLedger(target.accountId);
      return;
    }
    setDetails({
      kind: target.kind === "ledger" ? "valuation" : target.kind,
      accountId: target.accountId,
      title: node.label,
    });
  };
  const breadcrumbs = (side: string, label: string) => {
    const { ancestors } = drill(nodes, path(side));
    if (!ancestors.length || (!valuations && ancestors[0]?.id === "valuation"))
      return null;
    const ids = ancestors.map((n) => n.id);
    return (
      <Group gap="xs">
        <Button
          size="compact-xs"
          variant="subtle"
          leftSection={<IconArrowUp size={14} />}
          onClick={() => setPath(side, ids.slice(0, -1))}
        >
          Up
        </Button>
        <Anchor component="button" size="sm" onClick={() => setPath(side, [])}>
          {label}
        </Anchor>
        {ancestors.map((n, i) => (
          <Anchor
            component="button"
            size="sm"
            key={n.id}
            onClick={() => setPath(side, ids.slice(0, i + 1))}
          >
            / {n.label}
          </Anchor>
        ))}
      </Group>
    );
  };
  return (
    <Card withBorder radius="md" p="lg" data-testid="flow-of-funds">
      <Stack gap="md">
        <Group justify="space-between">
          <div>
            <Title order={3}>Flow of Funds</Title>
            <Text c="dimmed" size="sm">
              Amounts shown in {currency}
            </Text>
          </div>
          <SegmentedControl
            aria-label="Fund Scope"
            value={scope}
            onChange={(v) => update({ scope: v === "cash" ? "cash" : "all" })}
            data={[
              { label: "All Funds", value: "all" },
              { label: "Cash", value: "cash" },
            ]}
          />
        </Group>
        {scope === "cash" && !hasCash ? (
          <Text c="dimmed">
            No accounts are included in cash flow for this account book.
          </Text>
        ) : (
          <>
            <Grid gap="xl">
              <Grid.Col span={{ base: 12, md: 4 }}>
                <Reconciliation data={data} format={format} />
              </Grid.Col>
              <Grid.Col span={{ base: 12, md: 8 }} style={{ minWidth: 0 }}>
                <Stack gap="sm">
                  <Group justify="space-between" gap="xs">
                    <SegmentedControl
                      size="sm"
                      aria-label="Flow Breakdown"
                      value={allocation ? "allocation" : "sources"}
                      onChange={(v) =>
                        update({ allocation: v === "allocation" })
                      }
                      data={[
                        { label: "Sources & Uses", value: "sources" },
                        { label: "Allocation", value: "allocation" },
                      ]}
                    />
                    <SegmentedControl
                      size="sm"
                      aria-label="Flow View"
                      value={table ? "table" : "chart"}
                      onChange={(v) => update({ table: v === "table" })}
                      data={[
                        { label: "Chart", value: "chart" },
                        { label: "Table", value: "table" },
                      ]}
                    />
                  </Group>
                  {table ? (
                    <FundTable
                      key={storageKey}
                      {...{
                        nodes,
                        summary: data,
                        allocation,
                        storageKey,
                        format,
                        onOpen: open,
                      }}
                    />
                  ) : (
                    <>
                      <Switch
                        checked={valuations}
                        onChange={(e) =>
                          update({ valuations: e.currentTarget.checked })
                        }
                        label="Include Gains/Losses"
                        color="violet"
                        size="sm"
                      />
                      {allocation ? (
                        <>
                          {breadcrumbs(grouping, "All Accounts")}
                          <AllocationChart
                            {...{ colors, format, violet, valuations }}
                            nodes={allocationDrill.nodes}
                            onOpen={(n, v) =>
                              n.children.length
                                ? setPath(grouping, [
                                    ...allocationDrill.ancestors.map(
                                      (a) => a.id,
                                    ),
                                    n.id,
                                  ])
                                : open(n, v)
                            }
                          />
                        </>
                      ) : (
                        <>
                          {breadcrumbs("inflows", "Sources")}
                          {breadcrumbs("outflows", "Uses")}
                          <SourcesChart
                            {...{ colors, format, violet }}
                            scope={scopeName}
                            links={ribbons.links}
                            onOpen={(l) => {
                              if (l.node?.children.length)
                                setPath(l.direction, l.path);
                              else if (l.node) open(l.node, l.valuation);
                            }}
                          />
                          {ribbons.displayedChange !==
                            (valuations ? data.change : data.movement) && (
                            <Text size="xs" c="dimmed">
                              The chart uses displayed contributions. Their sum
                              differs from the reported total.
                            </Text>
                          )}
                        </>
                      )}
                      <Text size="xs" c="dimmed">
                        Double-click a group to drill down or an account to open
                        details.
                      </Text>
                    </>
                  )}
                </Stack>
              </Grid.Col>
            </Grid>
            {scope === "cash" && (
              <Text size="sm" c="dimmed">
                Cash includes transfers in transit between cash accounts.
                External flows use the cash posting date.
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
                title={
                  data.partial ? "Partial Data" : "Reconciliation Differences"
                }
              >
                {data.partial && (
                  <Text size="sm">
                    Some values are unavailable. Totals may be incomplete.
                  </Text>
                )}
                {!!data.difference && (
                  <Text size="sm">
                    Closing balance differs from opening balance plus total
                    change by {format.format(data.difference)}.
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
        )}
      </Stack>
      {details && load && onTransaction && (
        <FundTransactions
          load={load}
          onValuation={onValuation}
          title={details.title}
          query={{
            accountBookId,
            period,
            revision: funds.revision,
            scope,
            accountId: details.accountId,
            kind: details.kind,
          }}
          format={format}
          onOpen={onTransaction}
          onClose={() => setDetails(null)}
        />
      )}
    </Card>
  );
}
