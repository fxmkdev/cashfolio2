import { performanceMessage } from "@/shared/reporting/performance-diagnostic";
import type { PerformanceCode } from "../reporting/performance-diagnostic";
import type { TFunction } from "i18next";
import type { ReportingGrouping } from "../reporting/reporting-grouping";

export type AccountReturnBasis = "annualized" | "cumulative";
export type AccountReturnDiagnostic = {
  date?: string;
  code: PerformanceCode;
};
export type AccountReturnResult = {
  applicable: boolean;
  mwr: number | null;
  annualizedMwr: number | null;
  effectiveStartDate: string | null;
  effectiveEndDate: string | null;
  diagnostics: AccountReturnDiagnostic[];
};
export type AccountReturnTarget =
  | { kind: "account"; id: string }
  | { kind: "group"; id: string }
  | { kind: "total" };
export type AccountReturnScope = {
  accountBookId: string;
  accountState: "active" | "inactive" | "all";
  grouping: ReportingGrouping;
};
export type AccountReturnSummaries = {
  referenceCurrency: string;
  startDate: string;
  asOfDate: string;
  rows: (AccountReturnResult & { id: string })[];
  total: AccountReturnResult;
};
export type AccountReturnValuation = {
  id: string;
  date: string;
  kind: "opening" | "intermediate" | "closing";
  value: number | null;
};
export type AccountReturnCashFlow = {
  id: string;
  date: string;
  amount: number;
  transactionId: string | null;
  description: string;
};
export type AccountReturnDetails = AccountReturnResult & {
  name: string;
  referenceCurrency: string;
  startDate: string;
  asOfDate: string;
  valuations: AccountReturnValuation[];
  cashFlows: AccountReturnCashFlow[];
};

export function emptyAccountReturnResult(
  applicable = true,
  diagnostics: AccountReturnDiagnostic[] = [],
): AccountReturnResult {
  return {
    applicable,
    mwr: null,
    annualizedMwr: null,
    effectiveStartDate: null,
    effectiveEndDate: null,
    diagnostics,
  };
}

export function accountReturnExplanation(
  result: AccountReturnResult | undefined,
  t: TFunction<string>,
): string {
  if (!result) return t("reports:missingReturn");
  if (!result.applicable) return t("reports:returnEligibility");
  return (
    result.diagnostics
      .map((item) => performanceMessage(item.code, t))
      .join(" ") || t("reports:returnHelp")
  );
}

export type AccountReturnProgress = {
  context: string;
  workId: string;
  revision: string;
  sequence: number;
  phase: "history" | "calculation" | "complete";
  completed: number;
  total: number;
  referenceCurrency: string;
  startDate: string;
  asOfDate: string;
  publication: string;
  rows: AccountReturnSummaries["rows"];
  totalResult?: AccountReturnResult;
};
export type AccountReturnWorkResponse<T> =
  | {
      status: "pending";
      continuation: string;
      progress?: AccountReturnProgress;
      retryAfterMs?: number;
    }
  | { status: "restart" }
  | { status: "complete"; data: T; progress?: AccountReturnProgress };
