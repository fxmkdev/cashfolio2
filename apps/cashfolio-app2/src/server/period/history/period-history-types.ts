import type { HistoryMetric } from "../../../shared/reporting/history-metric";
import type { ConversionIssue } from "../../../shared/reporting/period-display";
import type {
  HistoryScopeOption,
  HistoryScopeSelection,
} from "../../../shared/reporting/history-scope";
import type { HistoryOpeningBalancePoint } from "./period-history-opening-balance.server";

export type PeriodHistoryGranularity = "month" | "year";

export type HistoryChild = {
  option: HistoryScopeOption;
  // Exact contribution for ranking and summing Other across the visible window.
  amount: string;
  issue?: ConversionIssue;
};

export type PeriodHistoryPoint = {
  children?: HistoryChild[];
  /** Sparse per-metric issues after applying the embedded report's scope. */
  valuation?: Partial<Record<HistoryMetric, ConversionIssue>>;
  incomplete?: { flows: boolean; balances: boolean };
  periodValue: string;
  periodLabel: string;
  periodStartDate?: string;
  periodEndDate: string;
  totalReturn: number;
  savings: number;
  cashFlow: number;
  income: number;
  expenses: number;
  gainsLosses: number;
  assets: number;
  liabilities: number;
  netWorth: number;
};

export type PeriodHistoryOpeningBalancePoint =
  import("../../money-boundary").NumericMoney<HistoryOpeningBalancePoint>;

export type PeriodHistoryResponse = {
  referenceCurrency: string;
  hasCashAccounts: boolean;
  openingBalancePoint: PeriodHistoryOpeningBalancePoint;
  points: PeriodHistoryPoint[];
  scopeOptions: {
    cashFlow: HistoryScopeOption[];
    income: HistoryScopeOption[];
    expenses: HistoryScopeOption[];
    gainsLosses: HistoryScopeOption[];
    netWorth: HistoryScopeOption[];
  };
  scopeSelection: {
    cashFlow: HistoryScopeSelection;
    income: HistoryScopeSelection;
    expenses: HistoryScopeSelection;
    gainsLosses: HistoryScopeSelection;
    netWorth: HistoryScopeSelection;
  };
};

export type HistoryIdentity = {
  userId: string;
  revision: string;
  utcDay: string;
  publication: string;
};

export type PeriodHistoryBatchResponse = Omit<
  PeriodHistoryResponse,
  "openingBalancePoint"
> & {
  nextBefore?: string;
  freshness?: HistoryIdentity & { validUntil: number };
  revision: string;
  openingBalancePoint: PeriodHistoryOpeningBalancePoint | null;
};
