import { afterAll, beforeAll, expect, it, vi } from "vitest";
import {
  bookId,
  createMutationDatabase,
  db,
  disposeMutationDatabase,
  resetMutationDatabase,
} from "../account-book-mutation.test-support";
import * as bookings from "./bookings.server";

vi.mock("../../redis.server", () => ({ getRedisClient: async () => null }));

const accountId = "checking";
const january = new Date("2026-01-31T00:00:00Z");
const february = new Date("2026-02-01T00:00:00Z");
const march = new Date("2026-03-01T00:00:00Z");
const data = { accountBookId: bookId, accountId, period: "2026-02" };

beforeAll(async () => {
  await createMutationDatabase();
  await resetMutationDatabase();
  await db.account.create({
    data: {
      id: accountId,
      accountBookId: bookId,
      name: "Checking",
      type: "BALANCE",
      unit: "CURRENCY",
      currency: "CHF",
      groupId: "A",
    },
  });
  const gainLoss = await db.account.findFirstOrThrow({
    where: { accountBookId: bookId, equityAccountSubtype: "GAIN_LOSS" },
  });
  await db.transaction.create({
    data: {
      accountBookId: bookId,
      id: "adjustment",
      description: "Adjustment",
    },
  });
  await db.booking.createMany({
    data: [
      { id: "cash", accountId, value: "25", date: january },
      { id: "gain", accountId: gainLoss.id, value: "-25", date: march },
    ].map((leg) => ({
      ...leg,
      accountBookId: bookId,
      transactionId: "adjustment",
      unit: "CURRENCY" as const,
      currency: "CHF",
      description: "",
    })),
  });
});
afterAll(disposeMutationDatabase);

async function moveBookings(inPeriod: boolean) {
  // The equity leg's date controls recorded eligibility independently of the cash leg.
  await db.$transaction([
    db.booking.update({
      where: { id_accountBookId: { id: "cash", accountBookId: bookId } },
      data: { date: inPeriod ? february : january },
    }),
    db.booking.update({
      where: { id_accountBookId: { id: "gain", accountBookId: bookId } },
      data: { date: inPeriod ? february : march },
    }),
  ]);
}

it.each([false, true])(
  "counts a booking exactly once during a concurrent move (initially in period: %s)",
  async (initiallyInside) => {
    const { getLedgerPageData } = await import("../ledger");
    await moveBookings(initiallyInside);
    // The harness writer has its own pool. Commit between the actual aggregate and row SELECTs.
    const readCarry = bookings.readLedgerCarry;
    const barrier = vi
      .spyOn(bookings, "readLedgerCarry")
      .mockImplementationOnce(async (...args) => {
        const result = await readCarry(...args);
        await moveBookings(!initiallyInside);
        return result;
      });
    try {
      const during = await getLedgerPageData({ data });
      expect(barrier).toHaveBeenCalledTimes(1);
      const after = await getLedgerPageData({ data });
      for (const [page, inside] of [
        [during, initiallyInside],
        [after, !initiallyInside],
      ] as const) {
        expect(page.balanceBeforePeriod).toBe(inside ? 0 : 25);
        expect(page.hasBookingsBeforePeriod).toBe(!inside);
        expect(page.rows).toMatchObject([
          {
            id: inside ? "cash" : "virtual-carry-over",
            balance: 25,
            isVirtualCarryOver: !inside,
          },
        ]);
        expect(page.firstBookingDate).toBe(
          (inside ? february : january).toISOString(),
        );
        expect(page.showGainLoss).toBe(inside);
        expect(page.accountTreeRow.balance).toBe(25);
      }
    } finally {
      barrier.mockRestore();
    }
  },
);
