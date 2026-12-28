import { toMoney, type Money } from "../../../shared/money";
import type {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../../../.prisma-client/enums";
import { createBalanceRateLookups } from "../../valuation/balance-rates.server";
import { computeRawBalanceInReferenceCurrency } from "../../valuation/reference-balance";

import type { AccountState } from "./types";

export type AccountReferenceBalanceSource = {
  id: string;
  type: AccountType;
  unit: Unit | null;
  currency: string | null;
  cryptocurrency: string | null;
  symbol: string | null;
  tradeCurrency: string | null;
};

export function getAccountsWhereClause(args: {
  accountBookId: string;
  accountState: AccountState;
  type?: AccountType;
  equityAccountSubtype?: EquityAccountSubtype;
}) {
  return {
    accountBookId: args.accountBookId,
    ...(args.accountState === "all"
      ? {}
      : { isActive: args.accountState === "active" }),
    type: args.type,
    ...(args.equityAccountSubtype
      ? { equityAccountSubtype: args.equityAccountSubtype }
      : undefined),
  };
}

export async function getDisplayBalanceInReferenceCurrencyByAccountId(args: {
  accounts: AccountReferenceBalanceSource[];
  rawBalanceByAccountId: Map<string, Money>;
  referenceCurrency: string;
  includeReferenceBalances: boolean;
}): Promise<Map<string, Money | null>> {
  const {
    accounts,
    rawBalanceByAccountId,
    referenceCurrency,
    includeReferenceBalances,
  } = args;

  if (!includeReferenceBalances) {
    return new Map(accounts.map((account) => [account.id, null] as const));
  }

  const rates = createBalanceRateLookups(referenceCurrency, new Date());
  return new Map(
    await Promise.all(
      accounts.map(async (account) => {
        const rawBalance = rawBalanceByAccountId.get(account.id) ?? toMoney(0);
        const rawBalanceInReferenceCurrency =
          await computeRawBalanceInReferenceCurrency({
            type: account.type,
            unit: account.unit,
            currency: account.currency,
            cryptocurrency: account.cryptocurrency,
            symbol: account.symbol,
            tradeCurrency: account.tradeCurrency,
            rawBalance,
            referenceCurrency,
            ...rates,
          });

        return [account.id, rawBalanceInReferenceCurrency] as const;
      }),
    ),
  );
}
