import { expect, it, vi } from "vitest";
import { addUtcDays } from "../../../shared/date";
import { mocks, request, restricted, single } from "./work.test-support";
import { getBreakdownComparisons } from "../../period";

const authorize = vi.hoisted(() => vi.fn());
vi.mock("../../../account-books/functions.server", () => ({
  ensureAuthorizedForAccountBookId: authorize,
}));
// Give each transport step a fresh request budget, as on the server.
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: (validate: (data: unknown) => unknown) => ({
      handler:
        (handler: (args: { data: unknown }) => Promise<unknown>) =>
        ({ data }: { data: unknown }) =>
          request(() => handler({ data: validate(data) })),
    }),
  }),
}));

it("resumes a cold previous category window across the single-date quote limit", async () => {
  const account = {
    id: "food",
    name: "Food",
    groupId: null,
    equityAccountSubtype: "EXPENSE",
  };
  const bookings = Array.from({ length: 251 }, (_, index) => ({
    id: String(index),
    accountId: account.id,
    date: addUtcDays(new Date("2021-01-01"), index),
    value: "40",
    unit: "CURRENCY",
    currency: "USD",
  }));
  const db = {
    $executeRaw: vi.fn(),
    accountBook: {
      findUniqueOrThrow: async () => ({
        startDate: new Date("2019-01-01"),
        referenceCurrency: "CHF",
        periodCacheRevision: "r1",
      }),
    },
    accountGroup: { findMany: async () => [] },
    account: { findMany: async () => [account] },
    booking: { findMany: async () => bookings },
  };
  mocks.transaction.mockImplementation((read: (tx: typeof db) => unknown) =>
    read(db),
  );
  mocks.fetch.mockImplementation((input: string) =>
    input.includes("timeframe") ? restricted() : single(),
  );
  const result = await getBreakdownComparisons({
    data: {
      accountBookId: "book",
      period: "years_2023-01-01_2025-12-31",
      mode: "previous",
    },
  });
  expect(authorize.mock.calls.length).toBeGreaterThan(1);
  expect(result.averages?.ranges).toEqual([
    {
      from: "2020-01-01T00:00:00.000Z",
      to: "2022-12-31T00:00:00.000Z",
    },
  ]);
  expect(result.averages?.expense).toMatchObject({ total: 9287, skipped: 0 });
});
