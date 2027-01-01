import { type HistoryMetric } from "@/shared/reporting/history-metric";
import {
  isHistoryScopedMetric,
  type HistoryScopeOption,
  type HistoryScopeSelection,
} from "@/shared/reporting/history-scope";
import { parseExplicitPeriodSelection } from "@/shared/reporting/period";

export type HistoryAccountDrillTarget = {
  kind: "ledger" | "reconciliation";
  accountId: string;
};

export function resolveHistoryAccountDrillTarget(args: {
  metric: HistoryMetric;
  scope?: HistoryScopeSelection;
  options: HistoryScopeOption[];
}): HistoryAccountDrillTarget | null {
  if (!isHistoryScopedMetric(args.metric)) return null;
  const option = args.options.find(
    (candidate) => candidate.value === args.scope,
  );
  if (!option) return null;

  if (args.metric !== "gainsLosses" && option.kind === "account") {
    const accountId = option.value.slice("account:".length);
    return accountId && !accountId.startsWith("virtual:")
      ? { kind: "ledger", accountId }
      : null;
  }
  if (args.metric !== "gainsLosses") return null;

  return option.accountId
    ? { kind: "reconciliation", accountId: option.accountId }
    : null;
}

export function buildHistoryAccountDrillNavigation(args: {
  accountBookId: string;
  target: HistoryAccountDrillTarget;
  periodValue: string;
}) {
  if (!parseExplicitPeriodSelection(args.periodValue)) return null;
  return {
    to:
      args.target.kind === "ledger"
        ? ("/$accountBookId/$accountId" as const)
        : ("/$accountBookId/dashboard/gains-losses/$accountId" as const),
    params: {
      accountBookId: args.accountBookId,
      accountId: args.target.accountId,
    },
    search: { period: args.periodValue },
  };
}
