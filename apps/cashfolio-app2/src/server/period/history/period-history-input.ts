import { parseLifetimePeriod } from "../../../shared/reporting/lifetime-period";
import { assertRecord, requireStringField } from "../../input-validation";
import { parseExplicitPeriodSelectionFromUnknown } from "../../../shared/reporting/period";
import {
  COMPARISON_MONTHS,
  isSpecificPeriod,
  type SpecificPeriod,
} from "../../../shared/reporting/comparison-periods";
import { COMPARISON_YEARS } from "../../../shared/reporting/yearly-comparisons";
import { readAccountBookInput } from "../../read-input-validation";
import {
  readHistoryPageSize,
  type HistoryGranularity,
} from "../../../shared/reporting/history-window-policy";
import {
  isHistoryScopedMetric,
  parseHistoryScopeSelection,
  type HistoryScopeSelection,
  type HistoryScopedMetric,
} from "../../../shared/reporting/history-scope";
import {
  normalizeUserLocaleInput,
  type UserLocale,
} from "../../../user-locale";

export type HistoryInput = {
  lifetimePeriod?: string;
  annualReport?: boolean;
  overviewRevision?: string;
  comparisonPeriod?: string;
  baselinePeriod?: SpecificPeriod;
  before?: string;
  pageSize: number;
  accountBookId: string;
  granularity: HistoryGranularity;
  scopedMetric?: HistoryScopedMetric;
  cashFlowScope: HistoryScopeSelection;
  incomeScope: HistoryScopeSelection;
  expenseScope: HistoryScopeSelection;
  gainLossScope: HistoryScopeSelection;
  netWorthScope: HistoryScopeSelection;
  locale: UserLocale;
};

function readHistoryCursor(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length > 7)
    throw new Error("Invalid History cursor.");
  return value;
}

function parseHistoryGranularity(value: unknown): HistoryGranularity {
  if (value === "month" || value === "year") return value;
  throw new Response("Invalid history granularity. Use month or year.", {
    status: 400,
  });
}

function parseOptionalHistoryScopedMetric(
  value: unknown,
): HistoryScopedMetric | undefined {
  return isHistoryScopedMetric(value) ? value : undefined;
}

function parseHistoryScopeSelectionOrDefault(
  value: unknown,
): HistoryScopeSelection {
  return parseHistoryScopeSelection(value) ?? "total";
}

export function validateHistoryInput(data: unknown): HistoryInput {
  assertRecord(data);
  const book = readAccountBookInput(data);
  const granularity = parseHistoryGranularity(data.granularity);
  const comparison = parseExplicitPeriodSelectionFromUnknown(
    data.comparisonPeriod,
  );
  const baseline = data.baselinePeriod;
  if (
    baseline !== undefined &&
    (!isSpecificPeriod(baseline) ||
      !comparison ||
      parseExplicitPeriodSelectionFromUnknown(baseline)?.granularity !==
        comparison.granularity ||
      baseline >= comparison.value ||
      data.pageSize !== 1)
  )
    throw new Error("Invalid History comparison baseline.");
  if (
    data.comparisonPeriod !== undefined &&
    (!comparison ||
      comparison.granularity === "multi-year" ||
      data.before !== undefined ||
      (comparison.granularity === "month"
        ? granularity !== "month" ||
          (data.pageSize !== 1 && data.pageSize !== COMPARISON_MONTHS)
        : granularity !== "year" ||
          (!baseline && data.pageSize !== COMPARISON_YEARS)))
  )
    throw new Error("Invalid History comparison period.");
  if (
    data.annualReport !== undefined &&
    (data.annualReport !== true ||
      granularity !== "year" ||
      !data.before ||
      comparison)
  )
    throw new Error("Invalid annual report window.");
  if (
    data.lifetimePeriod !== undefined &&
    (data.annualReport !== true ||
      typeof data.lifetimePeriod !== "string" ||
      !parseLifetimePeriod(data.lifetimePeriod))
  )
    throw new Error("Invalid lifetime History period.");
  return {
    ...book,
    ...(data.lifetimePeriod && { lifetimePeriod: data.lifetimePeriod }),
    ...(data.annualReport === true && {
      annualReport: true,
      overviewRevision: requireStringField(data, "overviewRevision"),
    }),
    comparisonPeriod: comparison?.value,
    ...(baseline && { baselinePeriod: baseline }),
    before: readHistoryCursor(data.before),
    granularity,
    pageSize: readHistoryPageSize(data.pageSize, granularity),
    scopedMetric: parseOptionalHistoryScopedMetric(data.scopedMetric),
    cashFlowScope: parseHistoryScopeSelectionOrDefault(data.cashFlowScope),
    incomeScope: parseHistoryScopeSelectionOrDefault(data.incomeScope),
    expenseScope: parseHistoryScopeSelectionOrDefault(data.expenseScope),
    gainLossScope: parseHistoryScopeSelectionOrDefault(data.gainLossScope),
    netWorthScope: parseHistoryScopeSelectionOrDefault(data.netWorthScope),
    locale: normalizeUserLocaleInput(data.locale),
  };
}
