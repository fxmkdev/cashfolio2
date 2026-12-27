import { moneyRound2, type Money } from "../../../shared/money";
import {
  FUND_PAGE_SIZE,
  type FundDetailPage,
  type FundDetailQuery,
  type FundScope,
} from "../../../shared/reporting/flow-of-funds";
// A rolling period may resolve to new dates even when no books were edited.
export function fundRevision(
  revision: string,
  range: { from: string; to: string },
) {
  return JSON.stringify([revision, range.from, range.to]);
}

export type Contribution = {
  scope: FundScope;
  kind: FundDetailQuery["kind"];
  accountId: string;
  transactionId: string;
  date: Date;
  description?: string | null;
  amount: Money;
  estimated?: boolean;
};
export type Collect = (contribution: Contribution) => void;
export function detailCollector(query: FundDetailQuery) {
  const byTransaction = new Map<string, Contribution>();
  const collect: Collect = (c) => {
    if (
      c.scope !== query.scope ||
      c.kind !== query.kind ||
      c.accountId !== query.accountId ||
      (query.direction === "inflows" && !c.amount.gt(0)) ||
      (query.direction === "outflows" && !c.amount.lt(0))
    )
      return;
    const current = byTransaction.get(c.transactionId);
    if (!current) {
      byTransaction.set(c.transactionId, { ...c });
      return;
    }
    current.amount = current.amount.plus(c.amount);
    current.estimated ||= c.estimated;
    if (current.date < c.date) current.date = c.date;
  };
  function page(): FundDetailPage {
    const sorted = Array.from(byTransaction.values()).sort(
      (a, b) =>
        b.date.getTime() - a.date.getTime() ||
        a.transactionId.localeCompare(b.transactionId),
    );
    return {
      total: sorted.length,
      rows: sorted
        .slice(query.page * FUND_PAGE_SIZE, (query.page + 1) * FUND_PAGE_SIZE)
        .map((c) => ({
          id: c.transactionId,
          date: c.date.toISOString(),
          description: c.description || "Transaction",
          amount: moneyRound2(c.amount).toNumber(),
          estimated: !!c.estimated,
        })),
    };
  }
  return { collect, page };
}
