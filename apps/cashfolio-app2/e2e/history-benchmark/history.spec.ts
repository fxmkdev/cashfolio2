import Decimal from "decimal.js";
import { expect, test, type Page } from "../support/fixtures";
import { prisma } from "../support/db-client";
import {
  editExpense,
  revision,
  seedHousehold,
  seedPrices,
  type Household,
} from "./household";
import {
  measure,
  verifyBackfill,
  verifyEditedReturn,
  type Mode,
  type Sample,
} from "./measure";
import { report } from "./report";

const modes = ["month", "year"] as const;

async function runSequence(page: Page, book: Household) {
  const initialRevision = await revision(book.id);
  const samples: Sample[] = [];
  const balances = new Map<Mode, number>();
  // Month and year entries use distinct keys. Warm each immediately after its cold load.
  for (const mode of modes) {
    const cold = await measure(page, book, mode, "cold", initialRevision);
    const warm = await measure(page, book, mode, "warm", initialRevision);
    expect(warm.latestNetWorth).toBe(cold.latestNetWorth);
    balances.set(mode, cold.latestNetWorth);
    const returned = await measure(page, book, mode, "return", initialRevision);
    expect(returned.latestNetWorth).toBe(cold.latestNetWorth);
    samples.push(cold.sample, warm.sample, returned.sample);
  }
  await editExpense(book.id);
  const editedRevision = await revision(book.id);
  expect(editedRevision).not.toBe(initialRevision);
  for (const mode of modes) {
    const edited = await measure(page, book, mode, "post-edit", editedRevision);
    expect(edited.latestNetWorth).toBe(
      new Decimal(balances.get(mode)!).minus(1).toNumber(),
    );
    samples.push(edited.sample);
  }
  return samples;
}

test("History cold, warm and post-edit loads", async ({
  page,
  e2eExternalId,
}, testInfo) => {
  await seedPrices();
  const usage = await prisma.valuationProviderRequest.count();
  const probe = await seedHousehold(e2eExternalId, 12);
  const fixtures = [];
  for (let repeat = 1; repeat <= 3; repeat++) {
    for (const years of [3, 12])
      fixtures.push({
        repeat,
        book: await seedHousehold(e2eExternalId, years),
      });
  }
  // Use the same table sizes and current planner statistics from the first
  // visit onward, independent of when autovacuum notices the bulk insert.
  await prisma.$executeRaw`ANALYZE "Account", "Booking", "Transaction"`;

  for (const mode of modes)
    await test.step(`Verify ${mode} backfill with a delayed third request`, () =>
      verifyBackfill(page, probe, mode));

  await test.step("Reject an edited in-app visit", () =>
    verifyEditedReturn(page, async () => {
      await editExpense(probe.id);
      return revision(probe.id);
    }));
  const results = [];
  for (const { repeat, book } of fixtures) {
    const { years, accounts, transactions, bookings } = book;
    const samples =
      await test.step(`${years} years, repetition ${repeat}`, () =>
        runSequence(page, book));
    results.push({ repeat, years, accounts, transactions, bookings, samples });
  }
  const providerRequests =
    (await prisma.valuationProviderRequest.count()) - usage;
  expect(providerRequests, "Unexpected provider activity").toBe(0);
  await report(testInfo.outputPath("history.json"), results, providerRequests);
});
