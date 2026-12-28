import { expect, it } from "vitest";
import { Prisma } from "../../.prisma-client/client";
import { Unit } from "../../.prisma-client/enums";
import { transactionVersion } from "./transaction-version.server";
import { persistedTransaction as original } from "./transactions-mutations.test-support";

const version = transactionVersion(original);
const [first, second] = original.bookings;
it.each([
  { id: "replacement" },
  { accountId: "rebooked" },
  { sortOrder: 7 },
  { description: "changed" },
  { date: new Date("2026-02-01Z") },
  { unit: Unit.SECURITY },
  { currency: "USD" },
  { cryptocurrency: "BTC" },
  { symbol: "AAPL" },
  { tradeCurrency: "EUR" },
  { value: new Prisma.Decimal("-50.000000000000000000000000000001") },
])(
  "includes the persisted booking field %j even with unchanged parent timestamps",
  (change) => {
    const changed = {
      ...original,
      bookings: [first, { ...second, ...change }],
    };
    expect(transactionVersion(changed)).not.toBe(version);
  },
);

it("distinguishes removed bookings and accepts identical restored state", () => {
  expect(transactionVersion({ ...original, bookings: [first] })).not.toBe(
    version,
  );
  expect(
    transactionVersion({
      ...original,
      bookings: [first, { ...second, value: new Prisma.Decimal("-50.0") }],
    }),
  ).toBe(version);
});
