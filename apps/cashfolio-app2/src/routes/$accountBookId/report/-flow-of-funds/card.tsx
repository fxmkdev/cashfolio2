import { useDisplay, DisplayAmount } from "../-display";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import {
  Card,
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
  FundDirection,
} from "@/shared/reporting/flow-of-funds";
import type { ReportingGrouping } from "@/shared/reporting/reporting-grouping";
import { getReportNodeLabel } from "../-breakdown/-account-label";
import { Reconciliation, ReconciliationNotes } from "./reconciliation";
import { useFlowState } from "./use-flow-state";
import { Breakdown } from "./breakdown";
import { FundTransactions } from "./tables";

type FundTarget = NonNullable<FundNode["target"]>;

function findFundNode(
  nodes: FundNode[],
  target: FundTarget,
): FundNode | undefined {
  for (const node of nodes) {
    if (
      node.target?.kind === target.kind &&
      node.target.accountId === target.accountId
    )
      return node;
    const child = findFundNode(node.children, target);
    if (child) return child;
  }
}

type Props = {
  accountBookId: string;
  period: string;
  totalsPeriod?: string;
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
  totalsPeriod,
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
  const { t } = useTranslation("reports");

  const flowState = useFlowState(accountBookId);
  const {
    state: { scope, allocation },
    update,
  } = flowState;
  const [details, setDetails] = useState<{
    target: FundTarget;
    direction?: FundDirection;
  } | null>(null);
  const data = funds[scope];
  const display = useDisplay();
  const movements = display?.fundMovements(scope, data);
  const open = (
    node: FundNode,
    valuation: boolean,
    direction?: FundDirection,
  ) => {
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
    setDetails({ target, direction });
  };
  const selected =
    details &&
    findFundNode(
      (allocation ? data.allocation : data.sources)[grouping],
      details.target,
    );
  function detailTitle(node: FundNode, direction?: FundDirection) {
    const name = getReportNodeLabel(node);
    if (!direction) return name;
    return direction === "inflows"
      ? t("reports:inflowTitle", { name })
      : t("reports:outflowTitle", { name });
  }
  return (
    <Card
      withBorder
      radius="md"
      p="lg"
      data-testid="flow-of-funds"
      data-report-section="funds"
    >
      <Stack gap="md">
        <Group justify="space-between">
          <div>
            <Title order={3}>{t("reports:funds")}</Title>
            <Text c="dimmed" size="sm">
              {t("reports:amounts", { currency: currency })}
            </Text>
          </div>
          <SegmentedControl
            aria-label={t("reports:fundScope")}
            value={scope}
            onChange={(v) => update({ scope: v === "cash" ? "cash" : "all" })}
            data={[
              { label: t("reports:allFunds"), value: "all" },
              { label: t("reports:cashFunds"), value: "cash" },
            ]}
          />
        </Group>
        {scope === "cash" && !hasCash ? (
          <Text c="dimmed">{t("reports:noCashAccounts")}</Text>
        ) : (
          <>
            {display && movements && (
              <Group gap="xl">
                {(
                  [
                    [t("reports:inflows"), movements.inflows],
                    [t("reports:outflows"), movements.outflows],
                    [t("reports:netFlow"), movements.movement],
                  ] as const
                ).map(([label, figure]) => (
                  <div key={label}>
                    <Text size="sm">
                      {label} · {display.caption}
                    </Text>
                    <Text fw={700} size="xl">
                      <DisplayAmount display={display} figure={figure} />
                    </Text>
                  </div>
                ))}
              </Group>
            )}
            {totalsPeriod && (
              <Text fw={600}>
                {t("reports:periodTotals", { period: totalsPeriod })}
              </Text>
            )}
            <Reconciliation data={data} format={format} />
            <ReconciliationNotes {...{ scope, data, format }} />
            {display && <Text fw={600}>{display.caption}</Text>}
            <Breakdown
              {...flowState}
              {...{ data, grouping, colors, format, violet, open }}
            />
          </>
        )}
      </Stack>
      {details && selected && load && onTransaction && (
        <FundTransactions
          load={load}
          onValuation={onValuation}
          title={
            totalsPeriod
              ? [
                  detailTitle(selected, details.direction),
                  t("reports:periodTotals", { period: totalsPeriod }),
                ].join(" · ")
              : detailTitle(selected, details.direction)
          }
          query={{
            accountBookId,
            period,
            revision: funds.revision,
            scope,
            accountId: details.target.accountId,
            kind:
              details.target.kind === "ledger"
                ? "valuation"
                : details.target.kind,
            direction: details.direction,
          }}
          format={format}
          onOpen={onTransaction}
          onClose={() => setDetails(null)}
        />
      )}
    </Card>
  );
}
