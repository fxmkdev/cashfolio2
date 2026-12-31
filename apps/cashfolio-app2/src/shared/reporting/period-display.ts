import { moneyDivide, moneyRound2, toMoneyNumber } from "../money";
import type { BreakdownHierarchyNode } from "./breakdown-hierarchy";
import { toUtcPlainDate } from "../temporal-adapters";
import type { ExplicitPeriodSelection } from "./period";
import type { MultiYearCoverage } from "./multi-year-period";
import type {
  FundDisplay,
  FundAmounts,
  FundSourceIssues,
  FundScope,
} from "./flow-of-funds";
import type { ReportingGrouping } from "./reporting-grouping";

export type DisplayUnit = "total" | "annualAverage" | "monthlyAverage";
export type BreakdownFlow = "income" | "expenses";
type ScopedFlow = BreakdownFlow | "cashFlow";
export type PeriodFlow = ScopedFlow | "gainsLosses" | "savings" | "totalReturn";
export type ConversionIssue = "partial" | "unavailable";
export type FlowValuation = Partial<
  Record<
    PeriodFlow | "realizedGainLoss" | "unrealizedGainLoss",
    Partial<Record<string, ConversionIssue>>
  >
>;

type GainNode = {
  id: string;
  totalGainLoss: number;
  realizedGainLoss: number;
  unrealizedGainLoss: number;
  children: GainNode[];
};

type Overview = {
  multiYear?: MultiYearCoverage;
  selectedGranularity?: ExplicitPeriodSelection["granularity"];
  minBookingDate?: string;
  periodDateRange?: { from: string; to: string };
  stats: Record<PeriodFlow, number>;
  hasCashAccounts: boolean;
  flowValuation?: FlowValuation;
  historyScopeTotals: Record<ScopedFlow, Record<string, number>> | null;
  accountBreakdownsByGrouping: Record<
    ReportingGrouping,
    {
      gainsLossesBreakdown: { hierarchy: GainNode[] };
    }
  >;
};

// Year may start at the beginning of the book's partial opening month.
// Never shorten the range or count an incomplete month as a full one.
export function completeReportMonths(from: Date, to: Date, bookStart: Date) {
  const start = toUtcPlainDate(bookStart > from ? bookStart : from);
  const end = toUtcPlainDate(to);
  if (
    start.day !== 1 ||
    end.day !== end.daysInMonth ||
    bookStart > to ||
    from > to
  )
    return 0;
  return start.until(end.add({ days: 1 }), { largestUnit: "months" }).months;
}

function displayCoverage(overview: Overview) {
  const { multiYear, selectedGranularity, periodDateRange, minBookingDate } =
    overview;
  if (multiYear) return multiYear;
  if (
    (selectedGranularity === "year" || selectedGranularity === "rolling") &&
    periodDateRange &&
    minBookingDate
  ) {
    return {
      yearCount: 0,
      monthCount: completeReportMonths(
        new Date(periodDateRange.from),
        new Date(periodDateRange.to),
        new Date(minBookingDate),
      ),
    };
  }
}

export function periodDisplayUnits(
  coverage?: Pick<
    MultiYearCoverage,
    "yearCount" | "monthCount" | "lifetime"
  > & { partialYears?: boolean; rangeUnit?: string },
) {
  const units: DisplayUnit[] = ["total"];
  if (coverage && !coverage.partialYears && coverage.yearCount >= 2)
    units.push("annualAverage");
  if (coverage && coverage.monthCount >= 2) units.push("monthlyAverage");
  return {
    units,
    defaultUnit:
      coverage?.rangeUnit !== "months" &&
      coverage?.lifetime !== "all-time" &&
      units.includes("annualAverage")
        ? ("annualAverage" as const)
        : ("total" as const),
  };
}

function displayAmount(
  total: number,
  divisor: number,
  issue?: ConversionIssue,
) {
  return {
    total,
    divisor,
    value:
      issue === "unavailable"
        ? null
        : divisor === 1
          ? total
          : toMoneyNumber(moneyRound2(moneyDivide(total, divisor))) || 0,
    issue,
  };
}

type DisplayRow = Omit<BreakdownHierarchyNode, "children"> & {
  display: ReturnType<typeof displayAmount>;
  children: DisplayRow[];
};

function gainScopes(overview: Overview) {
  const scopes = new Map<string, number>();
  function visit(node: GainNode) {
    scopes.set(node.id, node.totalGainLoss);
    node.children.forEach(visit);
  }
  for (const breakdowns of Object.values(overview.accountBreakdownsByGrouping))
    breakdowns.gainsLossesBreakdown.hierarchy.forEach(visit);
  return scopes;
}

// Keep the original overview for ordering, percentages, actuals and reconciliation.
// Project each requested row independently, including totals pinned above a drill path.
export function buildPeriodDisplay<T extends Overview>(
  overview: T,
  requested?: DisplayUnit,
) {
  const { stats, flowValuation } = overview;
  const coverage = displayCoverage(overview);
  const { units, defaultUnit } = periodDisplayUnits(coverage);
  const unit = requested && units.includes(requested) ? requested : defaultUnit;
  const divisor =
    unit === "annualAverage"
      ? coverage!.yearCount
      : unit === "monthlyAverage"
        ? coverage!.monthCount
        : 1;
  const gains = gainScopes(overview);

  function issue(metric: PeriodFlow, scope: string) {
    if (metric === "cashFlow" && !overview.hasCashAccounts)
      return "unavailable";
    return flowValuation?.[metric]?.[scope];
  }

  function flow(metric: PeriodFlow, scope = "total") {
    const total =
      scope === "total"
        ? stats[metric]
        : metric === "gainsLosses"
          ? gains.get(scope)
          : metric === "savings" || metric === "totalReturn"
            ? undefined
            : overview.historyScopeTotals?.[metric][scope];
    return displayAmount(total ?? 0, divisor, issue(metric, scope));
  }

  const income = flow("income");
  const savings = flow("savings");
  const savingsRate =
    !income.total || income.value === null || savings.value === null
      ? null
      : toMoneyNumber(moneyDivide(savings.total, income.total));

  return {
    overview,
    units,
    unit,
    divisor,
    amount: (total: number, issue?: ConversionIssue) =>
      displayAmount(total, divisor, issue),
    flow,
    savingsRate,
    savingsRateIssue: income.issue ?? savings.issue,
    table(
      metric: BreakdownFlow,
      breakdown: {
        hierarchy: BreakdownHierarchyNode[];
        tableHierarchy?: BreakdownHierarchyNode[];
      },
    ) {
      function visit(node: BreakdownHierarchyNode): DisplayRow {
        return {
          ...node,
          display: displayAmount(node.amount, divisor, issue(metric, node.id)),
          children: node.children.map(visit),
        };
      }
      return (breakdown.tableHierarchy ?? breakdown.hierarchy).map(visit);
    },
    gainLoss(node: Omit<GainNode, "children">) {
      const status = issue("gainsLosses", node.id);
      return {
        realized: displayAmount(
          node.realizedGainLoss,
          divisor,
          flowValuation?.realizedGainLoss?.[node.id],
        ),
        unrealized: displayAmount(
          node.unrealizedGainLoss,
          divisor,
          flowValuation?.unrealizedGainLoss?.[node.id],
        ),
        total: displayAmount(node.totalGainLoss, divisor, status),
      };
    },
    fundMovements(
      scope: FundScope,
      row: FundAmounts &
        FundDisplay & {
          id?: string;
          sourceIssues?: FundSourceIssues;
          allocationIssue?: ConversionIssue;
          availableMovement?: number;
        },
    ) {
      // Source and allocation nodes may have the same ID. Only the summary
      // uses the canonical net flow, independent of gross source attribution.
      const unavailable =
        scope === "cash" && !overview.hasCashAccounts
          ? "unavailable"
          : undefined;
      const movement = row.id
        ? (row.allocationIssue ?? row.sourceIssues?.movement)
        : issue(scope === "cash" ? "cashFlow" : "savings", "total");
      const bookTotal = scope === "all" && !row.id;
      const valuation = bookTotal
        ? issue("gainsLosses", "total")
        : row.valuationIssue;
      const change = bookTotal
        ? issue("totalReturn", "total")
        : (row.changeIssue ??
          (row.id ? row.sourceIssues?.movement : undefined));
      return {
        valuation: displayAmount(
          row.valuation,
          divisor,
          unavailable ?? valuation,
        ),
        change: displayAmount(
          row.availableChange ?? row.change,
          divisor,
          unavailable ?? change,
        ),
        inflows: displayAmount(
          row.inflows,
          divisor,
          unavailable ?? row.sourceIssues?.inflows,
        ),
        outflows: displayAmount(
          row.outflows,
          divisor,
          unavailable ?? row.sourceIssues?.outflows,
        ),
        movement: displayAmount(
          row.availableMovement ?? row.movement,
          divisor,
          unavailable ?? movement,
        ),
      };
    },
  };
}
