import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../../../.prisma-client/enums";
import { toMoney } from "../../../shared/money";
import type {
  PeriodBaseCashFlowTransaction,
  PeriodBaseData,
} from "../base-data/period-base-data-types";
import {
  createScenario,
  loadPeriodOverview,
} from "../period-decimal-pipeline.test-support";

const date = new Date("2026-02-10");
function leg(
  id: string,
  value: number,
  day = date,
  subtype: EquityAccountSubtype | null = null,
  currency = "CHF",
) {
  return {
    id,
    value: toMoney(value),
    date: day,
    unit: Unit.CURRENCY,
    currency,
    cryptocurrency: null,
    symbol: null,
    tradeCurrency: null,
    account: {
      id,
      name: id,
      groupId: null,
      type: subtype ? AccountType.EQUITY : AccountType.BALANCE,
      isCashAccount: !subtype,
      equityAccountSubtype: subtype,
    },
  };
}
function book(
  transactions: PeriodBaseCashFlowTransaction[],
  balances: Record<string, [number, number, string?]>,
): PeriodBaseData {
  const base = createScenario();
  const entries = Object.entries(balances);
  const snapshot = (i: 0 | 1) =>
    entries.map(([accountId, values]) => ({
      accountId,
      rawBalance: toMoney(values[i]),
    }));
  return {
    ...base,
    baseAssetLiabilityAccounts: entries.map(([id, [, , currency]]) => ({
      ...base.baseAssetLiabilityAccounts[0]!,
      id,
      name: id,
      currency: currency ?? "CHF",
      unit: Unit.CURRENCY,
      symbol: null,
      tradeCurrency: null,
      isCashAccount: true,
      groupId: "group",
    })),
    allAccountGroups: [{ id: "group", name: "Group", parentGroupId: null }],
    flowOpening: { revision: "rev", balances: snapshot(0), clearing: [] },
    endOfPeriodRawBalances: snapshot(1),
    holdingAccountsResolved: [],
    holdingTransactions: [],
    initialHoldingBalances: [],
    equityBookings: transactions.flatMap((t) =>
      t.bookings.flatMap((b) =>
        b.account.equityAccountSubtype &&
        b.date >= base.selection.from &&
        b.date < base.selection.queryEndExclusive
          ? [
              {
                ...b,
                accountId: b.account.id,
                accountName: b.account.name,
                accountGroupId: null,
                equityAccountSubtype: b.account.equityAccountSubtype,
                transactionId: t.id,
              },
            ]
          : [],
      ),
    ),
    cashFlowTransactions: transactions,
    hasCashAccounts: true,
  };
}
export function fiveYears(base: PeriodBaseData) {
  base.periodValue = "5y-2026";
  base.selection = {
    ...base.selection,
    periodValue: base.periodValue,
    periodSpecifier: "multi-year",
    granularity: "multi-year",
    month: null,
    multiYear: { requestedYears: 5, yearCount: 5, monthCount: 60 },
    from: new Date("2022-01-01"),
    to: new Date("2026-12-31"),
    minPeriodDate: new Date("2022-01-01"),
    initialHoldingDate: new Date("2021-12-31"),
    queryEndExclusive: new Date("2027-01-01"),
  };
  return base;
}

const load = (baseData: PeriodBaseData) =>
  loadPeriodOverview({ accountBookId: "book-1", baseData });
const income = EquityAccountSubtype.INCOME,
  expense = EquityAccountSubtype.EXPENSE;

export { book, date, leg, load, income, expense };
