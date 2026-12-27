import { Prisma } from "../../../.prisma-client/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ensureAuthorizedForAccountBookId,
  ensureSameOriginRequestFromServerContext,
  invalidatePeriodBaseDataCacheForAccountBook,
  prisma,
  resetAccountBookSettingsMocks,
  restoreAccountBookSettingsMocks,
  tx,
  updateAccountBookSettings,
} from "./test-setup";

describe("updateAccountBookSettings", () => {
  beforeEach(() => {
    resetAccountBookSettingsMocks();
  });

  afterEach(() => {
    restoreAccountBookSettingsMocks();
  });

  it("updates name only without cache invalidation", async () => {
    tx.accountBook.update.mockResolvedValue({
      id: "book-1",
      name: "Renamed",
      referenceCurrency: "CHF",
      startDate: new Date("2026-01-03T00:00:00.000Z"),
    });

    const result = await updateAccountBookSettings({
      data: {
        accountBookId: "book-1",
        name: "  Renamed  ",
        referenceCurrency: "chf",
        startDate: "2026-01-03",
      },
    });

    expect(ensureSameOriginRequestFromServerContext).toHaveBeenCalledTimes(1);
    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledWith(
      "book-1",
      "OWNER",
    );
    expect(tx.booking.findFirst).not.toHaveBeenCalled();
    expect(tx.booking.updateMany).not.toHaveBeenCalled();
    expect(invalidatePeriodBaseDataCacheForAccountBook).not.toHaveBeenCalled();
    expect(result).toEqual({
      id: "book-1",
      name: "Renamed",
      referenceCurrency: "CHF",
      startDate: "2026-01-03T00:00:00.000Z",
    });
  });

  it("updates reference currency and invalidates cache", async () => {
    tx.accountBook.update.mockResolvedValue({
      id: "book-1",
      name: "Updated Book",
      referenceCurrency: "USD",
      startDate: new Date("2026-01-03T00:00:00.000Z"),
    });

    await updateAccountBookSettings({
      data: {
        accountBookId: "book-1",
        name: "Updated Book",
        referenceCurrency: "usd",
        startDate: "2026-01-03",
      },
    });

    expect(tx.accountBook.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          referenceCurrency: "USD",
        }),
      }),
    );
    expect(invalidatePeriodBaseDataCacheForAccountBook).toHaveBeenCalledWith(
      "book-1",
    );
  });

  it("updates start date and migrates opening transactions", async () => {
    tx.transaction.findMany.mockResolvedValue([
      { id: "tx-opening-1" },
      { id: "tx-opening-2" },
    ]);

    await updateAccountBookSettings({
      data: {
        accountBookId: "book-1",
        name: "Updated Book",
        referenceCurrency: "CHF",
        startDate: "2026-01-02",
      },
    });

    expect(tx.transaction.findMany).toHaveBeenCalledWith({
      where: {
        accountBookId: "book-1",
        bookings: {
          some: {
            account: {
              type: "EQUITY",
              equityAccountSubtype: "OPENING_BALANCES",
            },
          },
        },
      },
      select: { id: true },
    });
    expect(tx.booking.updateMany).toHaveBeenCalledWith({
      where: {
        accountBookId: "book-1",
        transactionId: {
          in: ["tx-opening-1", "tx-opening-2"],
        },
      },
      data: {
        date: new Date("2026-01-01T00:00:00.000Z"),
      },
    });
    expect(invalidatePeriodBaseDataCacheForAccountBook).toHaveBeenCalledWith(
      "book-1",
    );
  });

  it("rejects start date after the first non-opening booking date", async () => {
    tx.booking.findFirst.mockResolvedValue({
      date: new Date("2026-01-03T16:12:00.000Z"),
    });

    await expect(
      updateAccountBookSettings({
        data: {
          accountBookId: "book-1",
          name: "Updated Book",
          referenceCurrency: "CHF",
          startDate: "2026-01-04",
        },
      }),
    ).rejects.toEqual({ code: "bookStartAfterBooking", date: "2026-01-03" });

    expect(tx.accountBook.update).not.toHaveBeenCalled();
    expect(tx.booking.updateMany).not.toHaveBeenCalled();
    expect(invalidatePeriodBaseDataCacheForAccountBook).not.toHaveBeenCalled();
  });

  it("allows start date equal to the first non-opening booking date", async () => {
    tx.booking.findFirst.mockResolvedValue({
      date: new Date("2026-01-03T16:12:00.000Z"),
    });
    tx.accountBook.update.mockResolvedValue({
      id: "book-1",
      name: "Updated Book",
      referenceCurrency: "CHF",
      startDate: new Date("2026-01-03T00:00:00.000Z"),
    });

    await expect(
      updateAccountBookSettings({
        data: {
          accountBookId: "book-1",
          name: "Updated Book",
          referenceCurrency: "CHF",
          startDate: "2026-01-03",
        },
      }),
    ).resolves.toEqual({
      id: "book-1",
      name: "Updated Book",
      referenceCurrency: "CHF",
      startDate: "2026-01-03T00:00:00.000Z",
    });
  });

  it("rejects invalid reference currency", async () => {
    await expect(
      updateAccountBookSettings({
        data: {
          accountBookId: "book-1",
          name: "Updated Book",
          referenceCurrency: "INVALID",
          startDate: "2026-01-03",
        },
      }),
    ).rejects.toEqual({ code: "accountConstraint", issue: "referenceInvalid" });

    expect(tx.accountBook.update).not.toHaveBeenCalled();
  });

  it("rejects inherited object keys as reference currency", async () => {
    await expect(
      updateAccountBookSettings({
        data: {
          accountBookId: "book-1",
          name: "Updated Book",
          referenceCurrency: "toString",
          startDate: "2026-01-03",
        },
      }),
    ).rejects.toEqual({ code: "accountConstraint", issue: "referenceInvalid" });

    expect(tx.accountBook.update).not.toHaveBeenCalled();
  });

  it("rejects missing start date as required", async () => {
    await expect(
      updateAccountBookSettings({
        data: {
          accountBookId: "book-1",
          name: "Updated Book",
          referenceCurrency: "CHF",
          startDate: "",
        },
      }),
    ).rejects.toEqual({ code: "accountConstraint", issue: "startRequired" });

    expect(tx.accountBook.update).not.toHaveBeenCalled();
  });

  it("rejects future start date", async () => {
    await expect(
      updateAccountBookSettings({
        data: {
          accountBookId: "book-1",
          name: "Updated Book",
          referenceCurrency: "CHF",
          startDate: "2026-01-11",
        },
      }),
    ).rejects.toEqual({ code: "accountConstraint", issue: "startFuture" });
  });

  it("queries first non-opening booking by excluding opening transactions", async () => {
    await updateAccountBookSettings({
      data: {
        accountBookId: "book-1",
        name: "Updated Book",
        referenceCurrency: "CHF",
        startDate: "2026-01-02",
      },
    });

    expect(tx.booking.findFirst).toHaveBeenCalledWith({
      where: {
        accountBookId: "book-1",
        transaction: {
          bookings: {
            none: {
              account: {
                type: "EQUITY",
                equityAccountSubtype: "OPENING_BALANCES",
              },
            },
          },
        },
      },
      orderBy: [{ date: "asc" }, { id: "asc" }],
      select: { date: true },
    });
  });
  it("retries the full settings transaction without repeating authorization or cleanup", async () => {
    tx.accountBook.update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("deadlock", {
        code: "P2034",
        clientVersion: "test",
      }),
    );
    tx.transaction.findMany.mockResolvedValue([{ id: "tx-opening-1" }]);
    await updateAccountBookSettings({
      data: {
        accountBookId: "book-1",
        name: "Updated Book",
        referenceCurrency: "USD",
        startDate: "2026-01-02",
      },
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(tx.accountBook.findUniqueOrThrow).toHaveBeenCalledTimes(2);
    expect(tx.booking.updateMany).toHaveBeenCalledTimes(2);
    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledOnce();
    expect(ensureSameOriginRequestFromServerContext).toHaveBeenCalledOnce();
    expect(
      invalidatePeriodBaseDataCacheForAccountBook,
    ).toHaveBeenCalledExactlyOnceWith("book-1");
  });
});

vi.mock("node:timers/promises", () => ({
  setTimeout: vi.fn().mockResolvedValue(undefined),
}));
