import type { OrganizeMove } from "../shared/hierarchy-organize/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  revision: vi.fn(),
  write: vi.fn(),
  insert: vi.fn(),
  transaction: vi.fn(),
  lock: vi.fn(),
  authorizeRead: vi.fn(),
  authorizeWrite: vi.fn(),
  invalidate: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validator: (data: unknown) => unknown = (data) => data;
    const chain = {
      validator: (next: typeof validator) => {
        validator = next;
        return chain;
      },
      handler:
        (handler: (value: { data: unknown }) => unknown) =>
        ({ data }: { data: unknown }) =>
          handler({ data: validator(data) }),
    };
    return chain;
  },
}));
vi.mock("../prisma.server", () => ({
  prisma: { $transaction: mocks.transaction },
}));
vi.mock("../account-books/functions.server", () => ({
  ensureAuthorizedForAccountBookId: mocks.authorizeRead,
}));
vi.mock("./mutation-guard.server", () => ({
  ensureAuthorizedAccountBookMutation: mocks.authorizeWrite,
}));
vi.mock("./account-book-mutation.server", () => ({
  withAccountBookMutation: mocks.lock,
}));
vi.mock("./database-conflict-retry.server", () => ({
  withDatabaseConflictRetry: (operation: () => unknown) => operation(),
}));
vi.mock("./period/cache/period-base-data-cache.server", () => ({
  invalidatePeriodBaseDataCacheForAccountBook: mocks.invalidate,
}));
import {
  addDefaultAssetClasses,
  getAssetClassOrganizeData,
  moveAssetClassTreeItems,
} from "./asset-class-organize";

const initial = [
  {
    id: "first",
    name: "First",
    usesDefaultName: true,
    parentId: null as string | null,
    sortOrder: 0,
    assignments: [{ account: { isActive: true } }],
  },
  {
    id: "child",
    name: "Child",
    usesDefaultName: false,
    parentId: "first",
    sortOrder: 0,
    assignments: [{ account: { isActive: false } }],
  },
  {
    id: "last",
    name: "Last",
    usesDefaultName: false,
    parentId: null,
    sortOrder: 1,
    assignments: [],
  },
];
let records = structuredClone(initial);
const accountBookId = "book";
beforeEach(() => {
  vi.resetAllMocks();
  records = structuredClone(initial);
  mocks.read.mockImplementation(async () => structuredClone(records));
  mocks.revision.mockResolvedValue({ periodCacheRevision: "original" });
  mocks.write.mockImplementation(async ({ where, data }) =>
    Object.assign(
      records.find((node) => node.id === where.id_schemeId_accountBookId.id)!,
      data,
    ),
  );
  const tx = {
    accountBook: { findUniqueOrThrow: mocks.revision },
    classificationNode: {
      findMany: mocks.read,
      update: mocks.write,
      createMany: mocks.insert,
    },
  };
  const transaction = async (operation: (value: unknown) => unknown) => {
    const before = structuredClone(records);
    try {
      return await operation(tx);
    } catch (error) {
      records = before;
      throw error;
    }
  };
  mocks.transaction.mockImplementation(transaction);
  mocks.lock.mockImplementation((_id, operation) => transaction(operation));
});
const snapshot = () => getAssetClassOrganizeData({ data: { accountBookId } });
async function move(
  overrides: Partial<OrganizeMove & { version: string }> = {},
) {
  const before = await snapshot();
  return moveAssetClassTreeItems({
    data: {
      accountBookId,
      version: before.version,
      items: [{ id: "first", nodeType: "assetClass" }],
      parentId: "last",
      placement: "last",
      ...overrides,
    },
  });
}

describe("adding default asset classes", () => {
  const add = (version: string, ids = ["LISTED_EQUITIES", "EQUITIES"]) =>
    addDefaultAssetClasses({ data: { accountBookId, version, ids } });

  it("inserts only selected defaults in one scoped write and preserves assignments", async () => {
    const before = await snapshot();
    await add(before.version);
    expect(mocks.authorizeWrite).toHaveBeenCalledWith(accountBookId);
    expect(mocks.lock).toHaveBeenCalledWith(
      accountBookId,
      expect.any(Function),
    );
    expect(mocks.insert).toHaveBeenCalledExactlyOnceWith({
      data: [
        {
          accountBookId,
          schemeId: "assetClass",
          id: "EQUITIES",
          name: "Equities",
          usesDefaultName: true,
          parentId: null,
          sortOrder: 2,
        },
        {
          accountBookId,
          schemeId: "assetClass",
          id: "LISTED_EQUITIES",
          name: "Listed Equities",
          usesDefaultName: true,
          parentId: "EQUITIES",
          sortOrder: 0,
        },
      ],
    });
    expect(mocks.write).not.toHaveBeenCalled();
    expect(records).toEqual(initial);
    expect(mocks.invalidate).toHaveBeenCalledExactlyOnceWith(accountBookId);
  });

  it("checks write access before locking and rejects stale reviews under the lock", async () => {
    const before = await snapshot();
    mocks.authorizeWrite.mockRejectedValueOnce(new Error("Forbidden"));
    await expect(add(before.version)).rejects.toThrow("Forbidden");
    expect(mocks.lock).not.toHaveBeenCalled();
    records[0].usesDefaultName = false;
    await expect(add(before.version)).rejects.toMatchObject({
      code: "assetClassStale",
    });
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(mocks.invalidate).not.toHaveBeenCalled();
  });

  it("rechecks conflicts across enabled languages before inserting anything", async () => {
    records[2].name = "Aktien";
    const before = await snapshot();
    vi.stubEnv("ENABLED_UI_LANGUAGES", "en,de");
    try {
      await expect(
        add(before.version, ["REAL_ESTATE", "EQUITIES"]),
      ).rejects.toMatchObject({
        code: "assetClassNameConflict",
        language: "de",
      });
      expect(mocks.insert).not.toHaveBeenCalled();
      expect(mocks.invalidate).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("asset class organization", () => {
  it("authorizes a coherent scoped snapshot with counts and fresh deletion eligibility", async () => {
    const before = await snapshot();
    expect(mocks.authorizeRead).toHaveBeenCalledWith(accountBookId);
    expect(before.deleteRevision).toBe("original");
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "RepeatableRead",
    });
    expect(mocks.read).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { accountBookId, schemeId: "assetClass" },
      }),
    );
    expect(before.nodes[0]).toMatchObject({
      activeCount: 1,
      archivedCount: 0,
      nodeType: "assetClass",
    });
    expect(before.nodes[0]).not.toHaveProperty("isCashAccount");
    expect(before.actionAvailability.first.deletable).toBe(false);
    expect(before.actionAvailability.child.deletable).toBe(true);
    records[0].assignments.push({ account: { isActive: false } });
    mocks.revision.mockResolvedValue({ periodCacheRevision: "changed" });
    expect(await snapshot()).toMatchObject({
      version: before.version,
      deleteRevision: "changed",
    });
    records.reverse();
    expect((await snapshot()).version).toBe(before.version);
  });
  it("rejects a stale move when only the name choice changed", async () => {
    const before = await snapshot();
    expect(before.nodes[0]).toMatchObject({ usesDefaultName: true });
    records[0].usesDefaultName = false;
    await expect(move({ version: before.version })).rejects.toEqual({
      code: "assetClassStale",
    });
    expect(mocks.write).not.toHaveBeenCalled();
  });
  it("serializes subtree moves and writes structural fields only", async () => {
    const result = await move();
    expect(mocks.authorizeWrite).toHaveBeenCalledWith(accountBookId);
    expect(mocks.lock).toHaveBeenCalledWith(
      accountBookId,
      expect.any(Function),
    );
    expect(result.changed).toBe(true);
    expect(records.find((node) => node.id === "first")?.parentId).toBe("last");
    expect(records.find((node) => node.id === "child")?.parentId).toBe("first");
    expect(records[0].assignments).toEqual(initial[0].assignments);
    for (const [call] of mocks.write.mock.calls) {
      expect(Object.keys(call.data).sort()).toEqual(["parentId", "sortOrder"]);
      expect(call.where.id_schemeId_accountBookId).toMatchObject({
        accountBookId,
        schemeId: "assetClass",
      });
    }
    expect(mocks.invalidate).toHaveBeenCalledOnce();
    expect(result.snapshot).toEqual(await snapshot());
  });
  it("returns the enabled languages and rejects a translated conflict in a multi-item move", async () => {
    vi.stubEnv("ENABLED_UI_LANGUAGES", "en,de");
    try {
      records[0].id = "EQUITIES";
      records[0].name = "Equities";
      records[1].name = "Aktien";
      records[1].parentId = "last";
      expect((await snapshot()).enabledLanguages).toEqual(["en", "de"]);
      await expect(
        move({
          items: [
            { id: "EQUITIES", nodeType: "assetClass" },
            { id: "child", nodeType: "assetClass" },
          ],
          parentId: null,
        }),
      ).rejects.toMatchObject({
        code: "assetClassNameConflict",
        language: "de",
      });
      expect(mocks.write).not.toHaveBeenCalled();
      records[1].parentId = null;
      expect(
        (
          await move({
            items: [{ id: "EQUITIES", nodeType: "assetClass" }],
            parentId: null,
            placement: "last",
          })
        ).changed,
      ).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("does not write or invalidate an effective no-op", async () => {
    expect((await move({ parentId: null, placement: "first" })).changed).toBe(
      false,
    );
    expect(mocks.write).not.toHaveBeenCalled();
    expect(mocks.invalidate).not.toHaveBeenCalled();
  });
  it.each([
    { version: "stale" },
    { parentId: "foreign" },
    { parentId: "child" },
    { items: [{ id: "foreign", nodeType: "assetClass" as const }] },
    { placement: "before" as const, anchorId: "child", parentId: null },
    {
      items: [
        { id: "first", nodeType: "assetClass" as const },
        { id: "first", nodeType: "assetClass" as const },
      ],
    },
  ])("rejects invalid or stale moves atomically: %j", async (overrides) => {
    await expect(move(overrides)).rejects.toThrow();
    expect(records).toEqual(initial);
    expect(mocks.write).not.toHaveBeenCalled();
    expect(mocks.invalidate).not.toHaveBeenCalled();
  });
  it("validates resulting sibling names before writing", async () => {
    records.push({
      id: "duplicate",
      name: "First",
      usesDefaultName: true,
      parentId: "last",
      sortOrder: 0,
      assignments: [],
    });
    await expect(move()).rejects.toMatchObject({
      code: "assetClassNameConflict",
      language: "en",
    });
    expect(mocks.write).not.toHaveBeenCalled();
  });
  it("rolls back earlier updates if a later write fails", async () => {
    mocks.write
      .mockImplementationOnce(async ({ data }) =>
        Object.assign(records[0], data),
      )
      .mockRejectedValueOnce(new Error("Write failed"));
    await expect(move()).rejects.toThrow("Write failed");
    expect(records).toEqual(initial);
    expect(mocks.invalidate).not.toHaveBeenCalled();
  });
  it("checks permissions before reading or locking", async () => {
    mocks.authorizeRead.mockRejectedValueOnce(new Error("Forbidden"));
    await expect(snapshot()).rejects.toThrow("Forbidden");
    expect(mocks.read).not.toHaveBeenCalled();
    mocks.authorizeWrite.mockRejectedValueOnce(new Error("Forbidden"));
    await expect(move()).rejects.toThrow("Forbidden");
    expect(mocks.lock).not.toHaveBeenCalled();
  });
});
