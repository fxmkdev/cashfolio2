import {
  completeRead,
  stepInput,
  type ReadCursor,
} from "./valuation/history/continuation";
import { runPriceRead } from "./valuation/history/work.server";
import { readAccountInput } from "./read-input-validation";
import {
  readLedgerInput,
  readLedgerPeriodBoundsInput,
  readLedgerPageInput,
  type LedgerPageRequest,
} from "./ledger-input-validation";
import { startReadBudget } from "./resource-context.server";
import { toNumericMoney } from "./money-boundary";
import { toMoney } from "../shared/money";
import { createServerFn } from "@tanstack/react-start";
import { prisma } from "../prisma.server";
import { ensureAuthorizedForAccountBookId } from "../account-books/functions.server";
import { addUtcDays, startOfUtcDay } from "../shared/date";
import { doesLedgerAccountContextMatchAccount } from "./ledger-account-context";
import {
  withLedgerSnapshot,
  loadLedgerPageSnapshot,
  readLedgerBookings,
  readLedgerBounds,
  requireLedgerAccount,
  readLedgerBook,
} from "./ledger/page-snapshot.server";
import {
  ledgerHeader,
  presentLedger,
  presentLedgerPage,
} from "./ledger/presentation.server";

export { deriveLedgerPresentationData } from "./ledger-derivation";

const getLedgerPageDataStep = createServerFn({ method: "GET" })
  .validator((data: LedgerPageRequest & ReadCursor) =>
    stepInput(data, readLedgerPageInput(data)),
  )
  .handler(async ({ data: { query: data, continuation } }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    startReadBudget();
    return runPriceRead("getLedgerPageData", data, continuation, async () => {
      const snapshot = await loadLedgerPageSnapshot(data);
      return presentLedgerPage(data.accountBookId, snapshot);
    });
  });
export const getLedgerPageData = completeRead(getLedgerPageDataStep);

export const getAccountForLedger = createServerFn({ method: "GET" })
  .validator(readAccountInput)
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    const account = await requireLedgerAccount(data, prisma);
    const allGroups = await prisma.accountGroup.findMany({
      where: { accountBookId: data.accountBookId },
      select: { id: true, name: true, parentGroupId: true },
    });
    return ledgerHeader(account, allGroups);
  });

export const getLedgerAccountPersistedBalance = createServerFn({
  method: "GET",
})
  .validator(readAccountInput)
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    startReadBudget();
    const currentBalanceEndExclusive = addUtcDays(startOfUtcDay(new Date()), 1);
    const aggregateResult = await prisma.booking.aggregate({
      where: {
        accountId: data.accountId,
        accountBookId: data.accountBookId,
        date: { lt: currentBalanceEndExclusive },
      },
      _sum: { value: true },
    });

    return toNumericMoney(toMoney(aggregateResult._sum.value ?? toMoney(0)));
  });

export const getLedgerData = createServerFn({ method: "GET" })
  .validator(readLedgerInput)
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    startReadBudget();

    const { account, ledger } = await withLedgerSnapshot(async (db, today) => {
      const book = await readLedgerBook(data.accountBookId, db);
      const persisted = await db.account.findUniqueOrThrow({
        where: {
          id_accountBookId: {
            id: data.accountId,
            accountBookId: data.accountBookId,
          },
        },
        select: {
          type: true,
          equityAccountSubtype: true,
          unit: true,
          currency: true,
          cryptocurrency: true,
          symbol: true,
          tradeCurrency: true,
        },
      });

      const account =
        data.accountContext &&
        doesLedgerAccountContextMatchAccount({
          accountContext: data.accountContext,
          account: persisted,
        })
          ? data.accountContext
          : persisted;
      const ledger = await readLedgerBookings(
        db,
        data,
        book,
        today,
        data.includeFirstBookingDate,
      );
      return { account, ledger };
    });
    return presentLedger(
      ledger,
      { ...account, id: data.accountId },
      data.includeReferenceValues,
    );
  });

export const getLedgerPeriodBounds = createServerFn({ method: "GET" })
  .validator(readLedgerPeriodBoundsInput)
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    const book = await prisma.accountBook.findUniqueOrThrow({
      where: { id: data.accountBookId },
      select: { startDate: true },
    });
    return readLedgerBounds(
      prisma,
      data,
      book.startDate,
      startOfUtcDay(new Date()),
    );
  });
