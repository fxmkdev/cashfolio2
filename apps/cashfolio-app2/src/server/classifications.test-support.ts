import { vi } from "vitest";
export const mocks = {
  guard: vi.fn(),
  authorize: vi.fn(),
  invalidate: vi.fn(),
  lock: vi.fn(),
  tx: {
    accountBook: { findUniqueOrThrow: vi.fn() },
    classificationNode: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    accountClassification: { deleteMany: vi.fn(), createMany: vi.fn() },
  },
};
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate: (data: unknown) => unknown;
    const chain = {
      validator: (fn: typeof validate) => {
        validate = fn;
        return chain;
      },
      handler:
        (fn: (args: { data: unknown }) => unknown) =>
        (args: { data: unknown }) =>
          fn({ data: validate(args.data) }),
    };
    return chain;
  },
}));
vi.mock("../prisma.server", () => ({ prisma: mocks.tx }));
vi.mock("../account-books/functions.server", () => ({
  ensureAuthorizedForAccountBookId: mocks.authorize,
}));
vi.mock("./mutation-guard.server", () => ({
  ensureAuthorizedAccountBookMutation: mocks.guard,
}));
vi.mock("./account-book-mutation.server", () => ({
  withAccountBookMutation: mocks.lock,
}));
vi.mock("./database-conflict-retry.server", () => ({
  withDatabaseConflictRetry: (fn: () => unknown) => fn(),
}));
vi.mock("./period/cache/period-base-data-cache.server", () => ({
  invalidatePeriodBaseDataCacheForAccountBook: mocks.invalidate,
}));

export const nodes = [
  {
    id: "equities",
    name: "Equities",
    usesDefaultName: false,
    parentId: null,
    sortOrder: 0,
  },
  {
    id: "cash",
    name: "Cash",
    usesDefaultName: false,
    parentId: null,
    sortOrder: 1,
  },
];
