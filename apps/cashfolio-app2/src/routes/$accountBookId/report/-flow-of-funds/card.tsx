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
  FundDetailQuery,
} from "@/shared/reporting/flow-of-funds";
import type { ReportingGrouping } from "@/shared/reporting/reporting-grouping";
import { getReportNodeLabel } from "../-breakdown/-account-label";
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
  const { t } = useTranslation("reports");

  const flowState = useFlowState(accountBookId);
  const {
    state: { scope },
    update,
  } = flowState;
  const [details, setDetails] = useState<{
    kind: FundDetailQuery["kind"];
    accountId: string;
    title: string;
    direction?: FundDirection;
  } | null>(null);
  const data = funds[scope];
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
    const label = getReportNodeLabel(node);
    setDetails({
      kind: target.kind === "ledger" ? "valuation" : target.kind,
      accountId: target.accountId,
      direction,
      title: direction
        ? label +
          (direction === "inflows"
            ? t("reports:inflowSuffix")
            : t("reports:outflowSuffix"))
        : label,
    });
  };
  return (
    <Card withBorder radius="md" p="lg" data-testid="flow-of-funds">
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
            <Reconciliation data={data} format={format} />
            <Breakdown
              {...flowState}
              {...{ data, grouping, colors, format, violet, open }}
            />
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
