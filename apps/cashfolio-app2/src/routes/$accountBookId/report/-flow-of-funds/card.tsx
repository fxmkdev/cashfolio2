import { useState } from "react";
import {
  Card,
  Grid,
  Group,
  SegmentedControl,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import type {
  FlowOfFunds,
  LoadFundTransactions,
  FundNode,
  FundDetailQuery,
} from "@/shared/reporting/flow-of-funds";
import type { ReportingGrouping } from "@/shared/reporting/reporting-grouping";
import { Reconciliation, ReconciliationNotes } from "./reconciliation";
import { useFlowState } from "./use-flow-state";
import { Breakdown } from "./breakdown";
import { FundTransactions } from "./tables";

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
  const flowState = useFlowState(accountBookId);
  const {
    state: { scope },
    update,
  } = flowState;
  const [details, setDetails] = useState<{
    kind: FundDetailQuery["kind"];
    accountId: string;
    title: string;
  } | null>(null);
  const data = funds[scope];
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
                <Breakdown
                  {...flowState}
                  {...{ data, grouping, colors, format, violet, open }}
                />
              </Grid.Col>
            </Grid>
            <ReconciliationNotes {...{ scope, data, format }} />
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
