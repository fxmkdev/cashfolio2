import { afterEach, expect, it, vi } from "vitest";
import { getTransactionsData } from "./transactions-data";

const findMany = vi.hoisted(() => vi.fn());
vi.mock("../prisma.server", () => ({
  prisma: {
    accountBook: {
      findUniqueOrThrow: async () => ({
        startDate: new Date("2023-07-15"),
        referenceCurrency: "EUR",
      }),
    },
    transaction: { findMany },
    booking: { findMany: async () => [] },
  },
}));
vi.mock("../account-books/functions.server", () => ({
  ensureAuthorizedForAccountBookId: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: (validate: (input: unknown) => unknown) => ({
      handler:
        (read: (args: { data: unknown }) => unknown) =>
        ({ data }: { data: unknown }) =>
          read({ data: validate(data) }),
    }),
  }),
}));

afterEach(() => {
  vi.useRealTimers();
});

it.each([
  ["5y-2025", "2026-07-15", "2024-01-01", "2026-01-01"],
  ["5y-2025", "2027-07-15", "2024-01-01", "2026-01-01"],
  ["5y-2029", "2026-07-15", "2024-01-01", "2026-01-01"],
  ["5y-2025", "2024-06-01", "2024-01-01", "2024-01-01"],
])(
  "queries Transactions for %s on %s before the picker mounts",
  async (period, today, from, end) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(today));
    findMany.mockImplementation(async () => {
      vi.setSystemTime(new Date("2030-01-01"));
      return [];
    });
    const page = await getTransactionsData({
      data: { accountBookId: "book", period },
    });
    expect(page.rangeBounds).toEqual({
      minBookingDate: "2023-07-15T00:00:00.000Z",
      currentDate: new Date(today).toISOString(),
    });
    expect(findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          accountBookId: "book",
          bookings: {
            some: { date: { gte: new Date(from), lt: new Date(end) } },
          },
        },
      }),
    );
  },
);
