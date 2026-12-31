import { addUtcDays } from "../../../../shared/date";
import {
  lifetimePin,
  type LifetimePreset,
} from "../../../../shared/reporting/lifetime-period";
import { toUtcPlainDate } from "../../../../shared/temporal-adapters";
import { expect } from "vitest";
import {
  AccountType,
  EquityAccountSubtype,
} from "../../../../.prisma-client/enums";
import {
  householdAccounts,
  householdTransactions,
} from "../../../../staging-seed/dataset-household";
import {
  addAccount,
  book,
  post,
  transfer,
  type SeedBook,
} from "../../../../staging-seed/dataset-model";
import { insertSeedBooks } from "../../../../staging-seed/writer";
import { moneyRound2, toMoney } from "../../../../shared/money";
import { writer } from "../../base-data/period-database.test-support";

export const profiles = ["sparse", "busy", "oversized"] as const;
type Profile = (typeof profiles)[number];
const today = new Date("2026-07-15");

function addHoldingTransfer(target: SeedBook) {
  post(target, new Date("2025-05-01"), "Buy Bitcoin", [
    { accountKey: "current", value: "-1000" },
    { accountKey: "btc-transfer-source", value: "1" },
  ]);
  transfer(
    target,
    new Date("2025-05-02"),
    "Move Bitcoin",
    "btc-transfer-source",
    "btc-transfer-destination",
    "1",
  );
  post(target, new Date("2025-05-03"), "Sell Bitcoin", [
    { accountKey: "btc-transfer-destination", value: "-1" },
    { accountKey: "current", value: "1100" },
  ]);
}

function addControls(target: SeedBook, sparse: boolean) {
  addHoldingTransfer(target);
  addAccount(target, "repairs", "Repairs", AccountType.EQUITY, {
    equityAccountSubtype: EquityAccountSubtype.EXPENSE,
  });
  for (let year = 2015; year <= 2025; year++) {
    post(target, new Date(`${year}-12-31`), "Year-end transfer", [
      { accountKey: "current", value: "-37" },
      {
        accountKey: "savings",
        value: "37",
        date: new Date(`${year + 1}-01-01`),
      },
    ]);
    if (sparse && year % 2 === 0) continue;
    for (let day = 10; day < 16; day++) {
      transfer(
        target,
        new Date(`${year}-03-${day}`),
        "Repair",
        "current",
        "repairs",
        "20",
      );
    }
    if (sparse) {
      transfer(
        target,
        new Date(`${year}-01-01`),
        "Food",
        "current",
        "groceries",
        "45",
      );
      post(target, new Date(`${year}-06-30`), "Buy shares", [
        { accountKey: "aapl", value: "2" },
        { accountKey: "usd", value: "-250" },
      ]);
      post(target, new Date(`${year}-12-31`), "Sell shares", [
        { accountKey: "aapl", value: "-1" },
        { accountKey: "usd", value: "160" },
      ]);
    }
  }
  transfer(
    target,
    new Date("2026-01-01"),
    "Outside",
    "current",
    "groceries",
    "999",
  );
}

function extendBook(target: SeedBook, asOf: Date) {
  target.startDate = new Date("1922-07-15");
  for (const tx of target.transactions)
    if (tx.bookings.some((b) => b.accountKey === "opening"))
      for (const b of tx.bookings) b.date = new Date("1922-07-14");
  for (const day of ["1922-07-15", "1923-01-01", "2012-07-15"])
    transfer(target, new Date(day), "Early food", "current", "groceries", "17");
  const day = toUtcPlainDate(asOf);
  // January 1 has one shared cutoff. Otherwise exercise each independently.
  for (const cutoff of new Set([
    day.toString(),
    day.with({ month: 1, day: 1 }).toString(),
  ])) {
    post(target, addUtcDays(new Date(cutoff), -1), "Pending at cutoff", [
      { accountKey: "current", value: "-41" },
      { accountKey: "savings", value: "41", date: new Date(cutoff) },
    ]);
  }
  transfer(
    target,
    new Date(day.toString()),
    "Excluded",
    "current",
    "groceries",
    "567",
  );
}
export async function seed(
  profile: Profile | "fresh",
  long = false,
  asOf = new Date(),
) {
  const target = book(profile, profile, new Date("2015-01-01"));
  householdAccounts(target);
  if (profile !== "sparse") householdTransactions(target, today);
  addControls(target, profile === "sparse");
  if (long) extendBook(target, asOf);
  if (profile === "oversized") {
    for (const tx of target.transactions) {
      if (tx.bookings[0].date.toISOString().startsWith("2025-"))
        tx.description = tx.description.padEnd(4000, "x");
    }
  }
  const user = await writer.user.findUniqueOrThrow({
    where: { externalId: "fixture-owner" },
    select: { id: true },
  });
  const {
    books: [summary],
  } = await writer.$transaction(
    (tx) => insertSeedBooks(tx, { today, books: [target] }, [user]),
    { timeout: 120000 },
  );
  const accountBookId = summary.id;
  // Avoid planner changes in the middle of the matrix after bulk insertion.
  if (profile !== "fresh")
    await writer.$executeRaw`ANALYZE "Account", "Transaction", "Booking"`;
  const [info, rows] = await Promise.all([
    writer.accountBook.findUniqueOrThrow({
      where: { id: accountBookId },
      select: { periodCacheRevision: true },
    }),
    writer.booking.findMany({
      where: { accountBookId },
      select: {
        id: true,
        transactionId: true,
        date: true,
        value: true,
        account: {
          select: {
            id: true,
            name: true,
            isActive: true,
            type: true,
            equityAccountSubtype: true,
          },
        },
      },
    }),
  ]);
  expect(rows).toHaveLength(summary.bookings);
  if (profile !== "sparse") expect(rows.length).toBeGreaterThan(10000);
  console.info("Fixture", summary);
  return {
    accountBookId,
    profile,
    asOf,
    revision: info.periodCacheRevision,
    rows: rows.map((b) => ({
      ...b,
      day: b.date.toISOString().slice(0, 10),
      value: toMoney(b.value),
    })),
  };
}
type Fixture = Omit<Awaited<ReturnType<typeof seed>>, "profile"> & {
  profile: Profile | "fresh" | "partial";
};
type Rows = Fixture["rows"];
function sum(rows: Rows, negate = false) {
  const value = rows.reduce((total, b) => total.plus(b.value), toMoney(0));
  return moneyRound2(negate ? value.neg() : value).toNumber();
}

// Quotes are at par. Opposite transfer legs settle at different dates.
// A pending debit is offset by its clearing asset until the credit posts.
function balance(rows: Rows, through: string) {
  const pending = new Set(
    rows.filter((b) => b.day > through).map((b) => b.transactionId),
  );
  return sum(
    rows.filter(
      (b) =>
        b.day <= through &&
        b.account.type === "BALANCE" &&
        !pending.has(b.transactionId),
    ),
  );
}
function totals(rows: Rows) {
  return {
    income: sum(
      rows.filter((b) => b.account.equityAccountSubtype === "INCOME"),
      true,
    ),
    expenses: sum(
      rows.filter((b) => b.account.equityAccountSubtype === "EXPENSE"),
    ),
    groceries: sum(rows.filter((b) => b.account.name === "Groceries")),
  };
}
export function expected(fixture: Fixture, window: number | LifetimePreset) {
  const { rows, accountBookId, revision, profile } = fixture;
  const lifetime = typeof window === "string" ? window : undefined;
  const now = toUtcPlainDate(fixture.asOf);
  const from =
    typeof window === "number"
      ? `${2026 - window}-01-01`
      : window === "all-time"
        ? "1922-07-15"
        : "1923-01-01";
  const to =
    lifetime === "all-time"
      ? now.subtract({ days: 1 }).toString()
      : lifetime
        ? `${now.year - 1}-12-31`
        : "2025-12-31";
  const years = Number(to.slice(0, 4)) - Number(from.slice(0, 4)) + 1;
  const period = lifetime ?? (years === 1 ? "2025" : `${years}y-2025`);
  const pin = lifetime ? lifetimePin(lifetime, from, to) : period;
  const included = rows.filter((b) => b.day >= from && b.day <= to);
  const transactionIds = new Set(included.map((b) => b.transactionId));
  const postings = rows.filter((b) => transactionIds.has(b.transactionId));
  const groceries = included.filter((b) => b.account.name === "Groceries");
  const shares = included.filter(
    (b) => b.account.isActive && b.account.name === "Apple shares",
  );
  const repairs = included.filter((b) => b.account.name === "Repairs");
  expect(postings.length - included.length).toBeGreaterThanOrEqual(
    lifetime ? 1 : 2,
  );
  if (lifetime) {
    const cutoff = addUtcDays(new Date(to), 1).toISOString().slice(0, 10);
    expect(postings.some((b) => b.day === cutoff && b.value.eq(41))).toBe(true);
    expect(included.some((b) => b.day === to && b.value.eq(-41))).toBe(true);
  }
  const equity = included.filter(
    (b) =>
      b.account.equityAccountSubtype &&
      b.account.equityAccountSubtype !== "OPENING_BALANCES",
  );
  const points = Array.from({ length: years }, (_, i) => {
    const year = String(Number(from.slice(0, 4)) + i);
    const end = i === years - 1 ? to : year + "-12-31";
    return {
      year,
      end,
      start: i === 0 ? from : year + "-01-01",
      ...totals(included.filter((b) => b.day.startsWith(year))),
      netWorth: balance(rows, end),
    };
  });
  return {
    period,
    pin,
    lifetime,
    profile,
    accountBookId,
    years,
    revision,
    points,
    transactionIds,
    postings,
    groceries,
    shares,
    repairs,
    closingShares: sum(
      rows.filter(
        (b) =>
          b.day <= to &&
          b.account.isActive &&
          b.account.name === "Apple shares",
      ),
    ),
    range: {
      from: new Date(from).toISOString(),
      to: new Date(to).toISOString(),
    },
    equity: equity.length,
    totals: totals(included),
    opening: balance(
      rows,
      addUtcDays(new Date(from), -1).toISOString().slice(0, 10),
    ),
    closing: points.at(-1)!.netWorth,
  };
}
export type Expected = ReturnType<typeof expected>;
