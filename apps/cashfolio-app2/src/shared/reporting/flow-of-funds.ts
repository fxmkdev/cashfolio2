import type { ReportingGrouping } from "./reporting-grouping";

export type FundDirection = "inflows" | "outflows";
export type FundSourceIssues = Partial<
  Record<FundDirection | "movement", "partial" | "unavailable">
>;
export type FundScope = "all" | "cash";
export type FundAmounts = {
  opening: number;
  inflows: number;
  outflows: number;
  movement: number;
  valuation: number;
  change: number;
  closing: number;
};
export type FundDisplay = {
  valuationIssue?: "partial" | "unavailable";
  changeIssue?: "partial" | "unavailable";
  // Independently priced change when reconciliation lacks a balance or
  // rounds its components separately.
  availableChange?: number;
};
export type FundNode = FundAmounts &
  FundDisplay & {
    allocationIssue?: "partial" | "unavailable";
    // Only when an incomplete valuation leaves an inseparable gain in movement.
    availableMovement?: number;
    sourceIssues?: FundSourceIssues;
    id: string;
    label: string;
    accountGroupPath?: string[];
    target?: {
      kind: "ledger" | "source" | "clearing" | "valuation";
      accountId: string;
    };
    // Only fractional-cent leaves need extra precision to draw a proportional split.
    weights?: Record<FundDirection, string>;
    // Signed, unrounded chart amount for a balance account with flows both ways.
    netWeight?: string;
    children: FundNode[];
  };
export type FundSummary = FundAmounts &
  FundDisplay & {
    sourceIssues?: FundSourceIssues;
    afterFlow: number;
    difference: number;
    allocationDifference: number;
    sourceDifference: number;
    partial: boolean;
    estimated: boolean;
    sources: Record<ReportingGrouping, FundNode[]>;
    allocation: Record<ReportingGrouping, FundNode[]>;
  };
export type FlowOfFunds = Record<FundScope, FundSummary> & { revision: string };
export const CASH_TRANSIT_ACCOUNT_PREFIX = "cash-transit:";
export type FundDetailQuery = {
  accountBookId: string;
  period: string;
  revision: string;
  scope: FundScope;
  kind: "source" | "clearing" | "valuation";
  accountId: string;
  direction?: FundDirection;
  page: number;
};
export type FundDetailPage = {
  rows: {
    id: string;
    date: string;
    description: string;
    amount: number;
    estimated: boolean;
  }[];
  total: number;
};
export const FUND_PAGE_SIZE = 50;

export type LoadFundTransactions = (args: {
  data: FundDetailQuery;
  signal?: AbortSignal;
}) => Promise<FundDetailPage>;
