import type { Money } from "../../../shared/money";
import type { HistoryScopeOption } from "../../../shared/reporting/history-scope";
import type { DecimalValuationRateLookupResult as ValuationRateLookupResult } from "../../valuation/types";
import type { PeriodBaseData } from "../base-data/period-base-data-types";
import type { PeriodHistoryPoint } from "./period-history-types";
import type { HistoryMetricScopeFilter } from "./period-history-scopes.server";

export type PeriodHistoryPointMetrics = {
  children?: PeriodHistoryPoint["children"];
  valuation?: PeriodHistoryPoint["valuation"];
  incomplete?: PeriodHistoryPoint["incomplete"];
  totalReturn: Money;
  savings: Money;
  cashFlow: Money;
  income: Money;
  expenses: Money;
  gainsLosses: Money;
  assets: Money;
  liabilities: Money;
  netWorth: Money;
  scopeOptions: {
    cashFlow: HistoryScopeOption[];
    income: HistoryScopeOption[];
    expenses: HistoryScopeOption[];
    gainsLosses: HistoryScopeOption[];
    netWorth: HistoryScopeOption[];
  };
  scopedMetricValue?: Money;
};

export type HistoryValuationContext = {
  exchangeRateByKey: Map<string, Promise<ValuationRateLookupResult>>;
};

export type PeriodHistoryPointMetricsResult = {
  metrics: PeriodHistoryPointMetrics;
  cacheableFromPermanentValuationCache: boolean;
};

// Both embedded modes need price evidence. Only annual requests include
// skipped and offsetting activity in the scope picker.
export type HistoryValuationMode = "annual" | "embedded";

export type HistoryPointMetricsInput = {
  valuationMode?: HistoryValuationMode;
  accountBookId: string;
  period?: unknown;
  baseData?: PeriodBaseData;
  metricScopeFilter?: HistoryMetricScopeFilter;
  valuationContext?: HistoryValuationContext;
};
