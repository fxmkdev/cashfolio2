import {
  applyAccountReferenceBalances,
  getImmediateReferenceRows,
} from "./reference-balance-rows";
import { calculateReferenceCurrencyBalanceTotal } from "../grid/reference-balance-aggregation";
import { describe, expect, it } from "vitest";
import { AccountType, Unit } from "@/.prisma-client/enums";
import type { GroupBalanceAggregation } from "../grid/reference-balance-aggregation";
import type { PersistedAccountRow, PersistedGroupRow } from "../grid/rows";
import {
  REFERENCE_BALANCES_LOADING_DELAY_MS,
  getImmediateReferenceBalance,
  shouldShowReferenceBalanceLoadingIndicator,
} from "./reference-balance-loading";

function createAccountRow(
  balanceInReferenceCurrency: number | null,
): PersistedAccountRow {
  return {
    id: "account-1",
    rowType: "account",
    nodeType: "account",
    name: "Cash",
    type: AccountType.BALANCE,
    equityAccountSubtype: null,
    unit: Unit.CURRENCY,
    currency: "CHF",
    cryptocurrency: null,
    symbol: null,
    tradeCurrency: null,
    balance: 10,
    balanceInReferenceCurrency,
    openingBalance: null,
    parentId: undefined,
    isActive: true,
    groupId: undefined,
    sortOrder: 1,
    deletable: true,
    deleteDisabledReason: undefined,
    archivable: true,
    archiveDisabledReason: undefined,
    unarchivable: true,
    unarchiveDisabledReason: undefined,
  };
}

function createGroupRow(): PersistedGroupRow {
  return {
    id: "group-1",
    rowType: "accountGroup",
    nodeType: "accountGroup",
    name: "Assets",
    type: AccountType.BALANCE,
    equityAccountSubtype: null,
    unit: null,
    currency: null,
    cryptocurrency: null,
    symbol: null,
    tradeCurrency: null,
    balance: null,
    balanceInReferenceCurrency: null,
    openingBalance: null,
    parentId: undefined,
    isActive: true,
    groupId: "group-1",
    sortOrder: 1,
    deletable: true,
    deleteDisabledReason: undefined,
    archivable: true,
    archiveDisabledReason: undefined,
    unarchivable: true,
    unarchiveDisabledReason: undefined,
  };
}

describe("reference-balance-loading", () => {
  it("uses a 100ms delay to avoid loader flicker", () => {
    expect(REFERENCE_BALANCES_LOADING_DELAY_MS).toBe(100);
  });

  it("returns immediate value for same-currency account rows", () => {
    expect(
      getImmediateReferenceBalance({
        data: createAccountRow(10),
        referenceCurrency: "CHF",
      }),
    ).toBe(10);

    expect(
      getImmediateReferenceBalance({
        data: {
          ...createAccountRow(10),
          currency: "USD",
        },
        referenceCurrency: "CHF",
      }),
    ).toBeUndefined();
  });

  it.each(["CHF", "chf"])(
    "keeps the original %s number, exact text and total together when the background read is newer",
    (currency) => {
      const native = {
        ...createAccountRow(null),
        currency,
        balance: 10.004,
        exactReferenceBalance: "10.004",
      };
      const foreign = {
        ...createAccountRow(null),
        id: "foreign",
        currency: "USD",
        exactBalance: "10",
      };
      const initial = getImmediateReferenceRows([native, foreign], "CHF");
      const [cash, converted] = applyAccountReferenceBalances(
        initial,
        new Map([
          [native.id, 20],
          [foreign.id, 9.5],
        ]),
      );
      expect(cash).toMatchObject({
        balanceInReferenceCurrency: 10.004,
        exactReferenceBalance: "10.004",
      });
      expect(calculateReferenceCurrencyBalanceTotal([cash])).toEqual({
        balanceInReferenceCurrency: 10.004,
        exactReferenceBalance: "10.004",
      });
      expect(converted.balanceInReferenceCurrency).toBe(9.5);
    },
  );

  it("shows loader for unresolved account values while loading", () => {
    expect(
      shouldShowReferenceBalanceLoadingIndicator({
        data: createAccountRow(null),
        isReferenceBalancesLoading: true,
        balanceInReferenceCurrencyByGroupId: new Map(),
      }),
    ).toBe(true);

    expect(
      shouldShowReferenceBalanceLoadingIndicator({
        data: createAccountRow(10),
        isReferenceBalancesLoading: true,
        balanceInReferenceCurrencyByGroupId: new Map(),
      }),
    ).toBe(false);
  });

  it("shows loader for unresolved footer total while loading", () => {
    expect(
      shouldShowReferenceBalanceLoadingIndicator({
        data: {
          id: "__reference_currency_total_footer__",
          rowType: "referenceCurrencyTotalFooter",
          name: "Total",
          balanceInReferenceCurrency: null,
        },
        isReferenceBalancesLoading: true,
        balanceInReferenceCurrencyByGroupId: new Map(),
      }),
    ).toBe(true);

    expect(
      shouldShowReferenceBalanceLoadingIndicator({
        data: {
          id: "__reference_currency_total_footer__",
          rowType: "referenceCurrencyTotalFooter",
          name: "Total",
          balanceInReferenceCurrency: null,
        },
        isReferenceBalancesLoading: false,
        balanceInReferenceCurrencyByGroupId: new Map(),
      }),
    ).toBe(false);
  });

  it("shows loader for groups only when account descendants are unresolved", () => {
    const groupRow = createGroupRow();
    const loadingAggregation: GroupBalanceAggregation = {
      sum: 0,
      hasAccountDescendants: true,
      hasMissingReferenceBalance: true,
    };
    const resolvedAggregation: GroupBalanceAggregation = {
      sum: 5,
      hasAccountDescendants: true,
      hasMissingReferenceBalance: false,
    };

    expect(
      shouldShowReferenceBalanceLoadingIndicator({
        data: groupRow,
        isReferenceBalancesLoading: true,
        balanceInReferenceCurrencyByGroupId: new Map([
          [groupRow.id, loadingAggregation],
        ]),
      }),
    ).toBe(true);

    expect(
      shouldShowReferenceBalanceLoadingIndicator({
        data: groupRow,
        isReferenceBalancesLoading: true,
        balanceInReferenceCurrencyByGroupId: new Map([
          [groupRow.id, resolvedAggregation],
        ]),
      }),
    ).toBe(false);
  });
});
