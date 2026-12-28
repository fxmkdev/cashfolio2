import { beforeEach, describe, expect, test, vi } from "vitest";
import { notFound, rootRouteId } from "@tanstack/react-router";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "@/.prisma-client/enums";

import { getLedgerPageData } from "@/server/ledger";
import { createLedgerAccountEditModalProps } from "./account-edit-modal-props";
import {
  isLedgerPeriodFilterAvailable,
  loadLedgerPageData,
} from "./page-loader";

vi.mock("@/server/ledger", () => ({ getLedgerPageData: vi.fn() }));

const ledgerAccount: Awaited<ReturnType<typeof getLedgerPageData>>["account"] =
  {
    assetClassId: null,
    trackingMethod: "INDIVIDUAL_UNITS",

    id: "account-1",
    name: "Checking",
    isActive: true,
    type: AccountType.BALANCE,
    equityAccountSubtype: null,
    unit: Unit.CURRENCY,
    currency: "CHF",
    cryptocurrency: null,
    symbol: null,
    tradeCurrency: null,
    statementImportCsvFormat: null,
    isCashAccount: false,
    groupPathSegments: ["Bank accounts"],
  };

describe("loadLedgerPageData", () => {
  beforeEach(() => vi.resetAllMocks());
  test("propagates the root not-found signal from a single page request", async () => {
    const error = notFound({ routeId: rootRouteId });
    vi.mocked(getLedgerPageData).mockRejectedValue(error);
    const args = {
      accountBookId: "missing",
      accountId: "checking",
      period: "2026-02",
    };
    await expect(loadLedgerPageData(args)).rejects.toBe(error);
    expect(getLedgerPageData).toHaveBeenCalledExactlyOnceWith({ data: args });
  });
  test.each([
    { isActive: true, accountState: "active" },
    { isActive: false, accountState: "inactive" },
  ] as const)(
    "loads $accountState editor groups and validation nodes for the ledger account",
    async ({ isActive }) => {
      const account = {
        ...ledgerAccount,
        isActive,
      };
      const accountGroups = [
        {
          value: "group-1",
          label: "Bank accounts",
          type: AccountType.BALANCE,
          equityAccountSubtype: null,
          isCashAccount: false,
          parentGroupId: null,
          treePath: [],
          treeLabel: "Bank accounts",
        },
      ];
      const existingNodes = [
        {
          id: "sibling-account",
          name: "Savings",
          nodeType: "account" as const,
          groupId: "group-1",
          type: AccountType.BALANCE,
          unit: Unit.CURRENCY,
        },
      ];
      const accountTreeRow = {
        ...account,
        nodeType: "account" as const,
        groupId: "group-1",
        parentId: "group-1",
        sortOrder: null,
        balance: 0,
        balanceInReferenceCurrency: null,
        openingBalance: 0,
        deletable: true,
        deleteDisabledReason: undefined,
        archivable: isActive,
        archiveDisabledReason: undefined,
        unarchivable: !isActive,
        unarchiveDisabledReason: undefined,
      };

      vi.mocked(getLedgerPageData).mockResolvedValue({
        account,
        accounts: [],
        accountGroups,
        existingNodes,
        accountTreeRow,
        navigationGroups: [],
        showGainLoss: false,
        periodBounds: {
          minBookingDate: "2026-01-01T00:00:00.000Z",
          maxDate: "2026-10-16T00:00:00.000Z",
          currentDate: "2026-10-16T00:00:00.000Z",
          openingBalancesBookingDate: "2025-12-31T00:00:00.000Z",
        },
        rows: [],
        referenceCurrency: "CHF",
        firstBookingDate: null,
        balanceBeforePeriod: 0,
        hasBookingsBeforePeriod: false,
      });
      const data = await loadLedgerPageData({
        accountBookId: "book-1",
        accountId: account.id,
      });
      const props = createLedgerAccountEditModalProps({
        opened: true,
        onClose: vi.fn(),
        accountGroups: data.accountGroups,
        existingNodes: data.existingNodes,
        unitUsage: { currencies: ["CHF"], cryptocurrencies: [] },
        onSubmit: vi.fn(),
        initialValues: { ...data.accountTreeRow },
        editingId: data.account.id,
        typeDescriptor: "BALANCE",
      });
      expect(props.accountGroups).toBe(accountGroups);
      expect(props.existingNodes).toBe(existingNodes);
      expect(props.initialValues?.groupId).toBe("group-1");
    },
  );
});
describe("isLedgerPeriodFilterAvailable", () => {
  test("returns true for asset and liability accounts", () => {
    expect(
      isLedgerPeriodFilterAvailable({
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
      }),
    ).toBe(true);
    expect(
      isLedgerPeriodFilterAvailable({
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
      }),
    ).toBe(true);
  });

  test("returns true for non-opening-balance equity accounts", () => {
    expect(
      isLedgerPeriodFilterAvailable({
        type: AccountType.EQUITY,
        equityAccountSubtype: EquityAccountSubtype.EXPENSE,
      }),
    ).toBe(true);
  });

  test("returns false for opening-balance equity accounts", () => {
    expect(
      isLedgerPeriodFilterAvailable({
        type: AccountType.EQUITY,
        equityAccountSubtype: EquityAccountSubtype.OPENING_BALANCES,
      }),
    ).toBe(false);
  });
});
