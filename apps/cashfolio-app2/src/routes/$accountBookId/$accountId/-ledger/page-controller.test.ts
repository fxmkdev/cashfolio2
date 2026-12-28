import { describe, expect, test, vi } from "vitest";
import { Unit } from "@/.prisma-client/enums";

vi.mock("@/server/transactions", () => ({
  createSimpleTransaction: vi.fn(),
  createTransaction: vi.fn(),
  deleteTransaction: vi.fn(),
  getTransaction: vi.fn(),
  rebookBooking: vi.fn(),
  updateTransaction: vi.fn(),
}));

import {
  createLedgerMutationActions,
  type LedgerMutationState,
} from "./page-mutation-actions";

function createActions(args: {
  state: LedgerMutationState;
  api: unknown;
  invalidate: () => void;
  selectedPeriodValue?: string;
  setPeriodFilter?: (nextPeriodValue: string | undefined) => void;
  pendingScrollRef: { current: string | undefined };
}) {
  return createLedgerMutationActions({
    accountBookId: "book-1",
    accountId: "account-1",
    selectedPeriodValue: args.selectedPeriodValue,
    setPeriodFilter: args.setPeriodFilter ?? vi.fn(),
    invalidate: args.invalidate,
    state: args.state,
    pendingScrollRef: args.pendingScrollRef,
    api: args.api as Parameters<typeof createLedgerMutationActions>[0]["api"],
  });
}

describe("createLedgerMutationActions", () => {
  test("creates split transaction, closes modal state, invalidates, and schedules scroll", async () => {
    const invalidate = vi.fn();
    const pendingScrollRef: { current: string | undefined } = {
      current: undefined,
    };

    const state = { close: vi.fn() };

    const api = {
      createSimpleTransaction: vi.fn().mockResolvedValue({ id: "tx-simple" }),
      createTransaction: vi.fn().mockResolvedValue({ id: "tx-new" }),
      updateTransaction: vi.fn().mockResolvedValue(undefined),
      deleteTransaction: vi.fn().mockResolvedValue(undefined),
      getTransaction: vi.fn(),
      rebookBooking: vi.fn().mockResolvedValue(undefined),
    };

    const actions = createActions({
      invalidate,
      state,
      pendingScrollRef,
      api,
    });

    await actions.handleCreateTransaction({
      description: "Groceries",
      bookings: [
        {
          date: "2026-01-10T00:00:00.000Z",
          accountId: "account-1",
          description: "",
          unit: Unit.CURRENCY,
          currency: "CHF",
          cryptocurrency: undefined,
          symbol: undefined,
          tradeCurrency: undefined,
          value: "-20",
        },
        {
          date: "2026-01-10T00:00:00.000Z",
          accountId: "expense-1",
          description: "",
          unit: Unit.CURRENCY,
          currency: "CHF",
          cryptocurrency: undefined,
          symbol: undefined,
          tradeCurrency: undefined,
          value: "20",
        },
      ],
    });

    expect(api.createTransaction).toHaveBeenCalledWith({
      data: {
        accountBookId: "book-1",
        description: "Groceries",
        bookings: [
          {
            date: "2026-01-10T00:00:00.000Z",
            accountId: "account-1",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            cryptocurrency: undefined,
            symbol: undefined,
            tradeCurrency: undefined,
            value: "-20",
          },
          {
            date: "2026-01-10T00:00:00.000Z",
            accountId: "expense-1",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            cryptocurrency: undefined,
            symbol: undefined,
            tradeCurrency: undefined,
            value: "20",
          },
        ],
      },
    });
    expect(state.close).toHaveBeenCalledOnce();
    expect(pendingScrollRef.current).toBe("tx-new");
    expect(invalidate).toHaveBeenCalledOnce();
  });

  test("moves filtered ledgers to the created transaction period", async () => {
    const invalidate = vi.fn();
    const setPeriodFilter = vi.fn();
    const pendingScrollRef: { current: string | undefined } = {
      current: undefined,
    };
    const state = { close: vi.fn() };
    const api = {
      createTransaction: vi.fn().mockResolvedValue({ id: "tx-future" }),
      createSimpleTransaction: vi.fn(),
      updateTransaction: vi.fn(),
      deleteTransaction: vi.fn(),
      getTransaction: vi.fn(),
      rebookBooking: vi.fn(),
    };
    const actions = createActions({
      state,
      api,
      invalidate,
      selectedPeriodValue: "2026-01",
      setPeriodFilter,
      pendingScrollRef,
    });

    await actions.handleCreateTransaction({
      description: "",
      bookings: [
        {
          date: "2026-03-05T00:00:00.000Z",
          accountId: "account-1",
          description: "",
          unit: Unit.CURRENCY,
          currency: "CHF",
          value: "10",
        },
        {
          date: "2026-03-05T00:00:00.000Z",
          accountId: "counter-1",
          description: "",
          unit: Unit.CURRENCY,
          currency: "CHF",
          value: "-10",
        },
      ],
    });

    expect(setPeriodFilter).toHaveBeenCalledWith("2026-03");
    expect(invalidate).not.toHaveBeenCalled();
    expect(pendingScrollRef.current).toBe("tx-future");
  });

  test("updates transaction only when an editing transaction id exists", async () => {
    const invalidate = vi.fn();
    const pendingScrollRef: { current: string | undefined } = {
      current: undefined,
    };

    const state: LedgerMutationState = { close: vi.fn() };

    const api = {
      createSimpleTransaction: vi.fn().mockResolvedValue({ id: "tx-simple" }),
      createTransaction: vi.fn().mockResolvedValue({ id: "tx-new" }),
      updateTransaction: vi.fn().mockResolvedValue(undefined),
      deleteTransaction: vi.fn().mockResolvedValue(undefined),
      getTransaction: vi.fn(),
      rebookBooking: vi.fn().mockResolvedValue(undefined),
    };

    const actions = createActions({
      invalidate,
      state,
      pendingScrollRef,
      api,
    });

    await actions.handleUpdateTransaction({
      description: "No-op",
      bookings: [],
    });

    expect(api.updateTransaction).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();

    state.editingTransactionData = { id: "tx-edit", version: "a".repeat(64) };

    await actions.handleUpdateTransaction({
      description: "Updated",
      bookings: [
        {
          date: "2026-01-11T00:00:00.000Z",
          accountId: "account-1",
          description: "",
          unit: Unit.CURRENCY,
          currency: "CHF",
          cryptocurrency: undefined,
          symbol: undefined,
          tradeCurrency: undefined,
          value: "10",
        },
      ],
    });

    expect(api.updateTransaction).toHaveBeenCalledWith({
      data: {
        accountBookId: "book-1",
        transactionId: "tx-edit",
        version: "a".repeat(64),
        description: "Updated",
        bookings: [
          {
            date: "2026-01-11T00:00:00.000Z",
            accountId: "account-1",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            cryptocurrency: undefined,
            symbol: undefined,
            tradeCurrency: undefined,
            value: "10",
          },
        ],
      },
    });
    expect(state.close).toHaveBeenCalledOnce();
    expect(pendingScrollRef.current).toBe("tx-edit");
    expect(invalidate).toHaveBeenCalledOnce();
  });

  test("creates simple transaction and closes simple modal", async () => {
    const invalidate = vi.fn();
    const pendingScrollRef: { current: string | undefined } = {
      current: undefined,
    };

    const state = { close: vi.fn() };

    const api = {
      createSimpleTransaction: vi.fn().mockResolvedValue({ id: "tx-simple" }),
      createTransaction: vi.fn().mockResolvedValue({ id: "tx-new" }),
      updateTransaction: vi.fn().mockResolvedValue(undefined),
      deleteTransaction: vi.fn().mockResolvedValue(undefined),
      getTransaction: vi.fn(),
      rebookBooking: vi.fn().mockResolvedValue(undefined),
    };

    const actions = createActions({
      invalidate,
      state,
      pendingScrollRef,
      api,
    });

    await actions.handleCreateSimpleTransaction({
      date: "2026-01-10T00:00:00.000Z",
      description: "Snack",
      counterAccountId: "expense-1",
      amount: "5",
      direction: "CREDIT",
    });

    expect(api.createSimpleTransaction).toHaveBeenCalledWith({
      data: {
        accountBookId: "book-1",
        accountId: "account-1",
        date: "2026-01-10T00:00:00.000Z",
        description: "Snack",
        counterAccountId: "expense-1",
        amount: "5",
        direction: "CREDIT",
      },
    });
    expect(state.close).toHaveBeenCalledOnce();
    expect(pendingScrollRef.current).toBe("tx-simple");
    expect(invalidate).toHaveBeenCalledOnce();
  });

  test("rebooks and deletes with state reset + invalidation", async () => {
    const invalidate = vi.fn();
    const pendingScrollRef: { current: string | undefined } = {
      current: undefined,
    };

    const state: LedgerMutationState = {
      close: vi.fn(),
      rebooking: {
        bookingId: "booking-1",
        transactionId: "tx-rebook",
        bookingValue: 10,
        bookingUnit: {
          unit: Unit.CURRENCY,
          currency: "CHF",
          cryptocurrency: null,
          symbol: null,
          tradeCurrency: null,
        },
      },
    };

    const api = {
      deleteTransaction: vi.fn().mockResolvedValue(undefined),
      rebookBooking: vi
        .fn()
        .mockRejectedValueOnce(new Error("busy"))
        .mockResolvedValue(undefined),
    };

    const actions = createActions({
      invalidate,
      state,
      pendingScrollRef,
      api,
    });

    await expect(
      actions.handleRebookBooking({ targetAccountId: "account-2" }),
    ).rejects.toThrow("busy");
    expect(state.close).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
    expect(pendingScrollRef.current).toBeUndefined();
    await actions.handleRebookBooking({ targetAccountId: "account-2" });

    expect(api.rebookBooking).toHaveBeenCalledWith({
      data: {
        accountBookId: "book-1",
        bookingId: "booking-1",
        targetAccountId: "account-2",
      },
    });
    expect(state.close).toHaveBeenCalledOnce();
    expect(pendingScrollRef.current).toBe("tx-rebook");

    state.rebooking = undefined;
    state.deletingTransaction = { id: "tx-delete", description: "Old" };
    await actions.handleDeleteTransaction();

    expect(api.deleteTransaction).toHaveBeenCalledWith({
      data: {
        transactionId: "tx-delete",
        accountBookId: "book-1",
      },
    });
    expect(state.close).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenCalledTimes(2);
  });
});
