import { expect, test, vi } from "vitest";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "@/.prisma-client/enums";
import { updateTransaction } from "@/server/transactions";
import { createLedgerMutationActions } from "./page-mutation-actions";

vi.mock("@/server/transactions", () => ({
  createSimpleTransaction: vi.fn(),
  createTransaction: vi.fn(),
  deleteTransaction: vi.fn(),
  getTransaction: vi.fn(),
  rebookBooking: vi.fn(),
  updateTransaction: vi.fn(),
}));

test.each([
  ["2024-01-01", null],
  ["2025-12-31", null],
  ["2026-01-01", "2026-01"],
  ["2023-12-31", "2023-12"],
])(
  "keeps a simple payment visible after editing its date to %s",
  async (day, fallback) => {
    const invalidate = vi.fn();
    const setPeriodFilter = vi.fn();
    const pendingScrollRef = { current: undefined };
    const close = vi.fn();
    const version = "a".repeat(64);
    const actions = createLedgerMutationActions({
      accountBookId: "book",
      accountId: "cash",
      selectedPeriodValue: "5y-2025",
      periodBounds: { minBookingDate: "2023-07-15", currentDate: "2026-07-15" },
      state: { editingTransactionData: { id: "payment", version }, close },
      invalidate,
      setPeriodFilter,
      pendingScrollRef,
    });
    const date = new Date(day).toISOString();
    await actions.handleUpdateSimpleTransaction({
      values: {
        date,
        direction: "CREDIT",
        amount: "1200",
        description: "Repair",
        counterAccountId: "repairs",
      },
      currentAccount: { id: "cash", unit: Unit.CURRENCY, currency: "EUR" },
      allAccountOptions: [
        {
          value: "repairs",
          label: "Repairs",
          type: AccountType.EQUITY,
          equityAccountSubtype: EquityAccountSubtype.EXPENSE,
          unit: null,
        },
      ],
    });

    expect(vi.mocked(updateTransaction).mock.lastCall?.[0]?.data).toMatchObject(
      {
        transactionId: "payment",
        version,
        bookings: [
          { date, value: "-1200" },
          { date, value: "1200" },
        ],
      },
    );
    expect(close).toHaveBeenCalledOnce();
    expect(pendingScrollRef.current).toBe("payment");
    if (fallback) {
      expect(setPeriodFilter).toHaveBeenCalledExactlyOnceWith(fallback);
      expect(invalidate).not.toHaveBeenCalled();
    } else {
      expect(setPeriodFilter).not.toHaveBeenCalled();
      expect(invalidate).toHaveBeenCalledOnce();
    }
  },
);
