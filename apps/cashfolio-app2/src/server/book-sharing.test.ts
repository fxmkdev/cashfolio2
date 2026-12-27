import { beforeEach, afterEach, it, vi, expect } from "vitest";
import * as sharing from "./book-sharing";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  auth: vi.fn(),
  origin: vi.fn(),
  identities: vi.fn(),
  links: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    deleteMany: vi.fn(),
    findFirstOrThrow: vi.fn(),
    createMany: vi.fn(),
  },
  invites: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    upsert: vi.fn(),
    deleteMany: vi.fn(),
  },
  active: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: (validate: (data: unknown) => unknown) => ({
      handler:
        (fn: (args: { data: unknown }) => unknown) =>
        ({ data }: { data: unknown }) =>
          fn({ data: validate(data) }),
    }),
  }),
}));
vi.mock("../users/functions.server", () => ({ ensureUser: mocks.user }));
vi.mock("../auth/functions.server", () => ({
  ensureAuthenticated: mocks.auth,
}));
vi.mock("../security/same-origin.server", () => ({
  ensureSameOriginRequestFromServerContext: mocks.origin,
}));
vi.mock("../auth/logto-management.server", () => ({
  getLogtoUsers: mocks.identities,
}));
vi.mock("../prisma.server", () => ({
  prisma: {
    userAccountBookLink: mocks.links,
    accountBookInvitation: mocks.invites,
  },
}));
vi.mock("./account-book-mutation.server", () => ({
  withAccountBookMutation: async (
    _book: string,
    op: (tx: unknown) => unknown,
  ) =>
    op({
      userAccountBookLink: mocks.links,
      accountBookInvitation: mocks.invites,
      $queryRaw: mocks.active,
    }),
}));

const book = { accountBookId: "home" };
const viewer = { userId: "bob", role: "VIEWER", ...book };
const owner = { userId: "alice", role: "OWNER", ...book };
const email = "bob@example.test";
const claims = { sub: "logto-bob", email, email_verified: true };
const accept = () => sharing.acceptInvitation({ data: { token: "link" } });
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ACCOUNT_BOOK_SHARING_ENABLED", "true");
  mocks.user.mockResolvedValue({ id: "bob", externalId: claims.sub });
  mocks.auth.mockResolvedValue({ claims });
  mocks.links.findUnique.mockResolvedValue(viewer);
  mocks.links.findFirstOrThrow.mockResolvedValue(owner);
  mocks.links.findMany.mockResolvedValue([
    { ...owner, user: { externalId: "a" } },
  ]);
  mocks.identities.mockResolvedValue(
    new Map([["a", { name: "Alice", primaryEmail: "private@example.test" }]]),
  );
  mocks.invites.findUnique.mockResolvedValue({ ...book, email });
  mocks.invites.deleteMany.mockResolvedValue({ count: 1 });
  mocks.active.mockResolvedValue([{ id: "bob" }, { id: "alice" }]);
});
afterEach(() => vi.unstubAllEnvs());

it("omits all other Viewers, contact details and pending invitations", async () => {
  expect(await sharing.getBookRole({ data: book })).toBe("VIEWER");
  expect(await sharing.getMembers({ data: book })).toEqual({
    role: "VIEWER",
    ownerName: "Alice",
  });
  expect(mocks.links.findMany).toHaveBeenCalledWith(
    expect.objectContaining({ where: { ...book, role: "OWNER" } }),
  );
  expect(mocks.invites.findMany).not.toHaveBeenCalled();
});
it("returns only safe invitation fields to the Owner, even when profile lookup fails", async () => {
  mocks.links.findUnique.mockResolvedValue(owner);
  mocks.links.findMany.mockResolvedValue([
    { ...owner, user: { externalId: "a" } },
    { ...viewer, user: { externalId: "b" }, invitedEmail: email },
  ]);
  mocks.identities.mockRejectedValue(new Error("offline"));
  const expiresAt = new Date("2027-01-01T00:00:00Z");
  mocks.invites.findMany.mockResolvedValue([
    { email: "new@example.test", id: "invite", expiresAt },
  ]);
  expect(await sharing.getMembers({ data: book })).toMatchObject({
    role: "OWNER",
    viewers: [{ id: "bob", name: email }],
    invitations: [{ id: "invite", expiresAt: expiresAt.toISOString() }],
  });
  expect(mocks.invites.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      select: { email: true, id: true, expiresAt: true },
    }),
  );
});
it.each([
  ["Bob", email, "Bob", email],
  [null, email, email, null],
  ["personal@example.test", email, email, null],
  [null, null, "Unnamed Viewer", null],
  ["Bob", null, "Bob", null],
])(
  "keeps the membership address private after a profile change %#",
  async (name, invitedEmail, expectedName, expectedEmail) => {
    mocks.links.findUnique.mockResolvedValue(owner);
    mocks.links.findMany.mockResolvedValue([
      { ...owner, user: { externalId: "a" } },
      { ...viewer, user: { externalId: "b" }, invitedEmail },
    ]);
    const primaryEmail = "personal@example.test";
    mocks.identities.mockResolvedValue(
      new Map([["b", { name, primaryEmail, username: primaryEmail }]]),
    );
    mocks.invites.findMany.mockResolvedValue([]);
    const result = await sharing.getMembers({ data: book });
    expect(result).toMatchObject({
      viewers: [
        { id: viewer.userId, name: expectedName, email: expectedEmail },
      ],
    });
    expect(JSON.stringify(result)).not.toContain(primaryEmail);
  },
);

it("blocks Viewer membership administration and only lets them leave as themselves", async () => {
  const data = { ...book, id: "alice", email };
  for (const call of [
    sharing.inviteViewer,
    sharing.cancelInvitation,
    sharing.revokeViewer,
  ]) {
    await expect(call({ data })).rejects.toMatchObject({ status: 403 });
  }
  expect(mocks.invites.upsert).not.toHaveBeenCalled();
  expect(mocks.invites.deleteMany).not.toHaveBeenCalled();
  mocks.links.deleteMany.mockResolvedValue({ count: 1 });
  await sharing.leaveBook({ data });
  expect(mocks.links.deleteMany).toHaveBeenCalledExactlyOnceWith({
    where: viewer,
  });
  mocks.links.findUnique.mockResolvedValue(owner);
  await expect(sharing.leaveBook({ data })).rejects.toMatchObject({
    status: 403,
  });
});
it("stores only a digest, replaces the matching invitation and expires in seven days", async () => {
  mocks.links.findUnique.mockResolvedValue(owner);
  const start = Date.now();
  const token = await sharing.inviteViewer({
    data: { ...book, email: " Bob@Example.Test " },
  });
  expect(token).toMatch(/^[\w-]{43}$/);
  const { where, create, update } = mocks.invites.upsert.mock.calls[0][0];
  expect(where).toEqual({ accountBookId_email: { ...book, email } });
  expect(create).toEqual({ ...book, email, ...update });
  expect(update.tokenHash).toMatch(/^[a-f0-9]{64}$/);
  expect(JSON.stringify(create)).not.toContain(token);
  expect(update.expiresAt.getTime()).toBeGreaterThanOrEqual(start + 604800000);
  expect(update.expiresAt.getTime()).toBeLessThanOrEqual(
    Date.now() + 604800000,
  );
  await sharing.cancelInvitation({ data: { ...book, id: create.id } });
  expect(mocks.invites.deleteMany).toHaveBeenCalledWith({
    where: { ...book, id: create.id },
  });
});
it("blocks invitation creation and redemption during rollout", async () => {
  vi.stubEnv("ACCOUNT_BOOK_SHARING_ENABLED", "false");
  mocks.links.findUnique.mockResolvedValue(owner);
  await expect(
    sharing.inviteViewer({ data: { ...book, email } }),
  ).rejects.toEqual({ code: "invitations_unavailable" });
  await expect(accept()).rejects.toEqual({ code: "invitations_unavailable" });
  expect(mocks.invites.upsert).not.toHaveBeenCalled();
});
it("returns stable codes for invalid invitations and stale Viewer links", async () => {
  mocks.links.findUnique.mockResolvedValue(owner);
  await expect(
    sharing.inviteViewer({ data: { ...book, email: "invalid" } }),
  ).rejects.toEqual({ code: "invalid_invitation_email" });
  mocks.links.findFirst.mockResolvedValue(viewer);
  await expect(
    sharing.inviteViewer({ data: { ...book, email } }),
  ).rejects.toEqual({ code: "viewer_already_linked" });
  mocks.links.deleteMany.mockResolvedValue({ count: 0 });
  await expect(
    sharing.revokeViewer({ data: { ...book, id: viewer.userId } }),
  ).rejects.toEqual({ code: "viewer_not_found" });
  expect(mocks.invites.upsert).not.toHaveBeenCalled();
});
it.each([
  {},
  { ...claims, email_verified: false },
  { ...claims, email: undefined },
  { ...claims, sub: "other" },
  { ...claims, email: "another@example.test" },
])("leaves a link unused for an invalid identity %#", async (invalid) => {
  mocks.auth.mockResolvedValue({ claims: invalid });
  await expect(accept()).rejects.toThrow();
  expect(mocks.invites.deleteMany).not.toHaveBeenCalled();
});
it("consumes only a current invitation and grants only Viewer access", async () => {
  await expect(accept()).resolves.toBe("home");
  expect(mocks.origin).toHaveBeenCalledOnce();
  expect(mocks.invites.deleteMany).toHaveBeenCalledWith({
    where: {
      ...book,
      email,
      tokenHash: expect.any(String),
      expiresAt: { gt: expect.any(Date) },
    },
  });
  expect(mocks.links.createMany).toHaveBeenCalledWith({
    data: [{ ...viewer, invitedEmail: email }],
    skipDuplicates: true,
  });
});
it("rejects expired, cancelled, replaced, consumed and pending-deletion cases", async () => {
  mocks.invites.findUnique.mockResolvedValueOnce(null);
  await expect(accept()).rejects.toThrow();
  mocks.active.mockResolvedValueOnce([{ id: "bob" }]);
  await expect(accept()).rejects.toThrow();
  mocks.invites.deleteMany.mockResolvedValueOnce({ count: 0 });
  await expect(accept()).rejects.toThrow();
  expect(mocks.links.createMany).not.toHaveBeenCalled();
});
