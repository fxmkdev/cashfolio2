import Decimal from "decimal.js";
import { expect, it } from "vitest";
import { toUtcPlainDate, fromUtcPlainDate } from "../shared/temporal-adapters";
import { generateStagingDataset, type SeedBooking } from "./dataset";

function household(day: string) {
  return generateStagingDataset(new Date(day)).books[0]!;
}
const demo = household("2026-10-10");
const postings = demo.transactions.flatMap((tx) => tx.bookings);
const sum = (rows: SeedBooking[]) =>
  Decimal.sum(0, ...rows.map((row) => row.value));

it("changes yearly spending even without closed categories or currency conversions", () => {
  const active = demo.accounts.filter(
    (a) => a.isActive && a.equityAccountSubtype === "EXPENSE",
  );
  const keys = new Set(active.map((a) => a.key));
  const expenses = postings.filter((p) => keys.has(p.accountKey));
  expect(keys.size).toBeGreaterThanOrEqual(25);
  expect(new Set(expenses.map((p) => p.accountKey))).toEqual(keys);
  const annual = Array.from({ length: 12 }, (_, i) =>
    sum(
      expenses.filter(
        (p) => p.date.getUTCFullYear() === 2014 + i && p.currency === "CHF",
      ),
    ),
  );
  expect(
    Decimal.max(...annual)
      .div(Decimal.min(...annual))
      .gt("1.5"),
  ).toBe(true);
  expect(
    annual.filter(
      (total, i) =>
        i > 0 &&
        total
          .minus(annual[i - 1]!)
          .abs()
          .gt(5000),
    ).length,
  ).toBeGreaterThanOrEqual(3);
  const gapYear = postings.filter((p) => p.date.getUTCFullYear() === 2022);
  expect(gapYear.filter((p) => p.accountKey === "salary")).toHaveLength(7);
  const flows = new Set(
    demo.accounts
      .filter(
        (a) =>
          a.equityAccountSubtype === "INCOME" ||
          a.equityAccountSubtype === "EXPENSE",
      )
      .map((a) => a.key),
  );
  // Booked income is negative. Expenses exceed income in this CHF-only year.
  expect(sum(gapYear.filter((p) => flows.has(p.accountKey))).toString()).toBe(
    "10664.75",
  );
});

it("gives both active subgroups distinct histories and keeps the car archived", () => {
  for (const [parent, child] of [
    ["housing", "utilities"],
    ["leisure", "trips"],
  ] as const) {
    expect(demo.groups.find((g) => g.key === parent)?.isActive).toBe(true);
    expect(demo.groups.find((g) => g.key === child)).toMatchObject({
      parentKey: parent,
      isActive: true,
    });
    expect(
      demo.accounts.filter((a) => a.groupKey === child && a.isActive).length,
    ).toBeGreaterThanOrEqual(2);
  }
  const amounts = (key: string, period: string) =>
    sum(
      postings.filter(
        (p) => p.accountKey === key && p.date.toISOString().startsWith(period),
      ),
    );
  expect(amounts("flights", "2020").isZero()).toBe(true);
  expect(amounts("flights", "2021").isZero()).toBe(true);
  expect(amounts("flights", "2025").gt(3000)).toBe(true);
  expect(amounts("heating", "2025-01").gt(amounts("heating", "2025-07"))).toBe(
    true,
  );
  expect(postings.filter((p) => p.accountKey === "repairs")).toHaveLength(1);
  expect(amounts("car-depreciation", "2022").toString()).toBe("2575");
  expect(amounts("closed-car", "2023").toString()).toBe("-6500");
  expect(amounts("closed-fuel", "2022").gt(0)).toBe(true);
  expect(amounts("closed-fuel", "2023").isZero()).toBe(true);
});

it("settles the laptop deposit across years using only balance accounts", () => {
  const deposit = "laptop-deposit";
  expect(demo.accounts.find((a) => a.key === deposit)).toMatchObject({
    type: "BALANCE",
    isCashAccount: false,
    currency: "CHF",
  });
  const transfers = demo.transactions.filter(({ bookings }) =>
    bookings.some((b) => b.accountKey === deposit),
  );
  expect(
    transfers.map(({ bookings }) =>
      bookings.map(({ date, accountKey, value }) => [
        date.toISOString().slice(0, 10),
        accountKey,
        value,
      ]),
    ),
  ).toEqual([
    [
      ["2021-12-22", "current", "-1890"],
      ["2021-12-22", deposit, "1890"],
    ],
    [
      ["2022-01-06", deposit, "-1890"],
      ["2022-01-06", "current", "1890"],
    ],
  ]);
});

it.each([
  ["2026-10-04", "2026-10-05"],
  ["2026-12-31", "2027-01-01"],
])("keeps regular purchases stable after %s", (before, after) => {
  const original = household(before);
  const refreshed = household(after);
  const end = new Date(before);
  // Compare the common calendar range, including the previous cutoff.
  // The cash withdrawal and wallet purchase are seed-day examples.
  const regular = new Set([
    "groceries",
    "electricity",
    "heating",
    "coffee",
    "streaming",
    "restaurants",
    "clothing",
    "gifts",
    "tickets",
    "medical",
  ]);
  const purchases = (book: typeof demo) =>
    book.transactions.filter(({ bookings }) => {
      const first = bookings[0]!;
      return (
        first.date >= refreshed.startDate &&
        first.date <= end &&
        first.accountKey !== "wallet" &&
        bookings.some((p) => regular.has(p.accountKey))
      );
    });
  const expected = purchases(original);
  expect(expected.length).toBeGreaterThan(700);
  expect(purchases(refreshed)).toEqual(expected);
});

it.each([
  "2026-01-01",
  "2024-02-29",
  "2026-10-10",
  "2026-12-31",
  "2026-10-15",
  "2026-10-19",
  "2026-06-20",
])(
  "funds positions and keeps market data in the last three years through %s",
  (day) => {
    const book = household(day);
    const today = toUtcPlainDate(new Date(day));
    expect(toUtcPlainDate(book.startDate).toString()).toBe(
      `${today.year - 13}-07-01`,
    );
    const first = fromUtcPlainDate(today.subtract({ years: 3 }));
    const balances = new Map<string, Decimal>();
    const assets = new Set(
      book.accounts.filter((a) => a.type === "BALANCE").map((a) => a.key),
    );
    const debts = new Set(["loan", "closed-car-loan", "card"]);
    const rows = book.transactions
      .flatMap((tx) => tx.bookings)
      .sort((a, b) => {
        const byDay = a.date.getTime() - b.date.getTime();
        if (byDay) return byDay;
        // IDs can put payments before receipts, or repayments before borrowing.
        const adverseFirst = (p: SeedBooking) =>
          debts.has(p.accountKey) === new Decimal(p.value).isPositive() ? 0 : 1;
        return adverseFirst(a) - adverseFirst(b);
      });
    expect(
      rows.filter(
        (p) =>
          p.date < first &&
          (p.currency !== "CHF" || p.accountKey === "managed-portfolio"),
      ),
    ).toEqual([]);
    for (const p of rows) {
      if (!assets.has(p.accountKey)) continue;
      const balance = (balances.get(p.accountKey) ?? new Decimal(0)).plus(
        p.value,
      );
      if (debts.has(p.accountKey) ? balance.gt(0) : balance.lt(0)) {
        throw new Error(
          `${p.accountKey} reached ${balance} on ${p.date.toISOString()}`,
        );
      }
      balances.set(p.accountKey, balance);
    }
    expect(balances.get("closed-car-loan")?.isZero()).toBe(true);
    expect(balances.get("loan")?.lt(0)).toBe(true);
  },
);
