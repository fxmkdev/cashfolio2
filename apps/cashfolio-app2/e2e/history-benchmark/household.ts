import Decimal from "decimal.js";
import { createClient } from "redis";
import { Temporal } from "../../src/shared/temporal";
import {
  getCryptocurrencyRedisSeriesKey,
  getCurrencyRedisSeriesKey,
  getSecurityRedisSeriesKey,
} from "../../src/server/valuation/keys";
import {
  getOpeningBalancesBookingDate,
  startOfUtcDay,
} from "../../src/shared/date";
import {
  fromUtcPlainDate,
  toUtcPlainDate,
} from "../../src/shared/temporal-adapters";
import {
  householdAccounts,
  householdTransactions,
} from "../../src/staging-seed/dataset-household";
import { book, type SeedBook } from "../../src/staging-seed/dataset-model";
import { insertSeedBooks } from "../../src/staging-seed/writer";
import { assertSafeWriteTarget, prisma } from "../support/db-client";

export const today = startOfUtcDay(new Date());
const day = toUtcPlainDate(today);
// History ends on the last closed UTC day, even at month and year boundaries.
export const lastHistoryDay = day.subtract({ days: 1 });

function startDate(years: number) {
  return fromUtcPlainDate(
    lastHistoryDay.with({ month: 1, day: 1 }).subtract({ years: years - 1 }),
  );
}

const series = {
  CHF: getCurrencyRedisSeriesKey("CHF"),
  EUR: getCurrencyRedisSeriesKey("EUR"),
  BTC: getCryptocurrencyRedisSeriesKey("BTC"),
  ETH: getCryptocurrencyRedisSeriesKey("ETH"),
  AAPL: getSecurityRedisSeriesKey("AAPL", "USD"),
  MSFT: getSecurityRedisSeriesKey("MSFT", "USD"),
};

function prices(date: Date) {
  const step = toUtcPlainDate(date).dayOfYear % 31;
  return {
    CHF: 0.9,
    EUR: 0.96,
    BTC: 50_000 + step * 100,
    ETH: 2_000 + step * 10,
    AAPL: 180 + step,
    MSFT: 350 + step,
  };
}

export async function seedPrices() {
  const redis = createClient({
    url: process.env.REDIS_URL,
    socket: { reconnectStrategy: false },
  });
  redis.on("error", (error) => console.error("Benchmark Redis error", error));
  await redis.connect();
  try {
    // Valuation keys are shared across books. Only seed an empty test instance.
    if ((await redis.dbSize()) !== 0)
      throw new Error("History benchmark requires empty Redis.");
    for (const key of Object.values(series))
      await redis.ts.create(key, { RETENTION: 0 });
    const first = toUtcPlainDate(getOpeningBalancesBookingDate(startDate(12)));
    const samples = [];
    for (
      let current = first;
      Temporal.PlainDate.compare(current, day) <= 0;
      current = current.add({ days: 1 })
    ) {
      const date = fromUtcPlainDate(current);
      const rates = prices(date);
      for (const unit of Object.keys(series) as (keyof typeof series)[])
        samples.push({
          key: series[unit],
          timestamp: date.getTime(),
          value: rates[unit],
        });
    }
    for (let index = 0; index < samples.length; index += 500) {
      const batch = samples.slice(index, index + 500);
      const written = await redis.ts.mAdd(batch);
      if (
        written.length !== batch.length ||
        written.some((value, i) => value !== batch[i].timestamp)
      )
        throw new Error("Incomplete benchmark TimeSeries seed.");
    }
  } finally {
    redis.destroy();
  }
}

// Derive the expected opening amounts from the fixture, independently of History.
function expectedOpening(household: SeedBook) {
  const date = getOpeningBalancesBookingDate(household.startDate);
  const quotes = prices(date);
  let assets = new Decimal(0);
  let liabilities = new Decimal(0);
  for (const transaction of household.transactions) {
    for (const booking of transaction.bookings) {
      if (
        booking.date >= household.startDate ||
        booking.accountKey === "opening"
      )
        continue;
      const unit = booking.symbol ?? booking.cryptocurrency ?? booking.currency;
      let amount = new Decimal(booking.value);
      if (unit !== "CHF") {
        if (unit === "EUR") amount = amount.div(quotes.EUR);
        else if (unit !== "USD") {
          if (
            unit !== "BTC" &&
            unit !== "ETH" &&
            unit !== "AAPL" &&
            unit !== "MSFT"
          )
            throw new Error("Unexpected opening unit");
          amount = amount.times(quotes[unit]);
        }
        amount = amount.times(quotes.CHF);
      }
      if (amount.isNegative()) liabilities = liabilities.minus(amount);
      else assets = assets.plus(amount);
    }
  }
  return {
    date: date.toISOString(),
    assets: assets.toDecimalPlaces(2).toNumber(),
    liabilities: liabilities.toDecimalPlaces(2).toNumber(),
    netWorth: assets.minus(liabilities).toDecimalPlaces(2).toNumber(),
  };
}

export async function seedHousehold(externalId: string, years: number) {
  assertSafeWriteTarget();
  const household = book("household", "History benchmark", startDate(years));
  householdAccounts(household);
  householdTransactions(household, today);
  const user = await prisma.user.upsert({
    where: { externalId },
    update: {},
    create: { externalId },
    select: { id: true },
  });
  const result = await prisma.$transaction(
    (tx) => insertSeedBooks(tx, { today, books: [household] }, [user]),
    { timeout: 120_000 },
  );
  const { id, accounts, transactions, bookings } = result.books[0];
  return {
    id,
    years,
    accounts,
    transactions,
    bookings,
    months: (years - 1) * 12 + lastHistoryDay.month,
    opening: expectedOpening(household),
  };
}

export type Household = Awaited<ReturnType<typeof seedHousehold>>;

export async function revision(id: string) {
  const book = await prisma.accountBook.findUniqueOrThrow({
    where: { id },
    select: { periodCacheRevision: true },
  });
  return book.periodCacheRevision;
}

export async function editExpense(accountBookId: string) {
  const transaction = await prisma.transaction.findFirstOrThrow({
    where: {
      accountBookId,
      description: "Morning coffee at the station",
      bookings: { some: { date: fromUtcPlainDate(lastHistoryDay) } },
    },
    select: { bookings: { select: { id: true, value: true, currency: true } } },
  });
  const entries = transaction.bookings;
  if (
    entries.length !== 2 ||
    !entries.every((entry) => entry.currency === "CHF") ||
    !entries[0].value.plus(entries[1].value).isZero()
  )
    throw new Error("Expected a balanced CHF expense.");
  await prisma.$transaction(
    entries.map(({ id, value }) =>
      prisma.booking.update({
        where: { id_accountBookId: { id, accountBookId } },
        data: { value: value.plus(value.isNegative() ? -1 : 1).toString() },
      }),
    ),
  );
}
