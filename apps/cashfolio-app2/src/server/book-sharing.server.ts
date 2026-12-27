import { createHash, randomBytes } from "node:crypto";
import { createId } from "@paralleldrive/cuid2";
import { prisma } from "../prisma.server";
import { Temporal } from "../shared/temporal";
import { getLogtoUsers } from "../auth/logto-management.server";
import { withAccountBookMutation } from "./account-book-mutation.server";
import { withDatabaseConflictRetry } from "./database-conflict-retry.server";
import type { Prisma } from "../.prisma-client/client";

export function invitationsEnabled() {
  return __E2E_BUILD__ || process.env.ACCOUNT_BOOK_SHARING_ENABLED === "true";
}

function requireInvitations() {
  if (!invitationsEnabled()) throw new Error("Invitations are unavailable.");
}

export function normalizeEmail(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
  )
    throw new Error("Enter a valid email address.");
  return value.trim().toLowerCase();
}

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

type Link = { accountBookId: string; userId: string; role: "OWNER" | "VIEWER" };

export async function members(link: Link) {
  const { accountBookId, role } = link;
  const links = await prisma.userAccountBookLink.findMany({
    where: {
      accountBookId,
      ...(role === "VIEWER" ? { role: "OWNER" as const } : {}),
    },
    select: {
      userId: true,
      role: true,
      invitedEmail: true,
      user: { select: { externalId: true } },
    },
    orderBy: { userId: "asc" },
  });
  const identities = __E2E_BUILD__
    ? null
    : await getLogtoUsers(links.map((l) => l.user.externalId)).catch(
        () => null,
      );
  const owner = links.find((l) => l.role === "OWNER");
  if (!owner) throw new Error("This book is unavailable.");
  const profile = identities?.get(owner.user.externalId);
  const ownerName = profile?.name || profile?.username || "Owner";
  if (role === "VIEWER") return { role, ownerName } as const;
  const invitations = await prisma.accountBookInvitation.findMany({
    where: { accountBookId, expiresAt: { gt: new Date() } },
    orderBy: { email: "asc" },
    select: { id: true, email: true, expiresAt: true },
  });
  return {
    role,
    ownerName,
    enabled: invitationsEnabled(),
    viewers: links
      .filter((l) => l.role === "VIEWER")
      .map((l) => {
        const profile = identities?.get(l.user.externalId);
        // A Viewer may have switched their primary address since joining.
        const email = l.invitedEmail;
        const displayName = [profile?.name, profile?.username].find(
          (value) => value && !value.includes("@"),
        );
        return {
          id: l.userId,
          name: displayName || email || "Unnamed Viewer",
          email: displayName ? email : null,
        };
      }),
    invitations: invitations.map((i) => ({
      ...i,
      expiresAt: i.expiresAt.toISOString(),
    })),
  } as const;
}

function locked<T>(
  book: string,
  op: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return withDatabaseConflictRetry(() => withAccountBookMutation(book, op));
}

export async function invite(book: string, email: string) {
  requireInvitations();
  const token = randomBytes(32).toString("base64url");
  return locked(book, async (tx) => {
    if (
      await tx.userAccountBookLink.findFirst({
        where: { accountBookId: book, invitedEmail: email },
      })
    )
      throw new Error("This address already has access.");
    const expiresAt = new Date(
      Temporal.Now.instant().add({ hours: 168 }).epochMilliseconds,
    );
    const data = { id: createId(), tokenHash: digest(token), expiresAt };
    await tx.accountBookInvitation.upsert({
      where: { accountBookId_email: { accountBookId: book, email } },
      create: { ...data, email, accountBookId: book },
      update: data,
    });
    return token;
  });
}

export async function cancel(book: string, id: string) {
  await locked(book, async (tx) => {
    await tx.accountBookInvitation.deleteMany({
      where: { accountBookId: book, id },
    });
  });
}

export async function removeViewer(book: string, userId: string) {
  await locked(book, async (tx) => {
    const result = await tx.userAccountBookLink.deleteMany({
      where: { accountBookId: book, userId, role: "VIEWER" },
    });
    if (!result.count) throw new Error("Viewer not found.");
  });
}

export async function accept(
  token: string,
  user: { id: string; externalId: string },
  claims?: { sub?: string; email?: unknown; email_verified?: unknown },
) {
  requireInvitations();
  if (
    claims?.sub !== user.externalId ||
    claims.email_verified !== true ||
    !claims.email
  )
    throw new Error(
      "Sign in with the verified email address that received this invitation.",
    );
  const email = normalizeEmail(claims.email);
  const tokenHash = digest(token);
  const invalid =
    "This invitation is unavailable or belongs to a different email address.";
  const invitation = await prisma.accountBookInvitation.findUnique({
    where: { tokenHash },
    select: { accountBookId: true, email: true },
  });
  if (!invitation || invitation.email !== email) throw new Error(invalid);
  const { accountBookId } = invitation;
  return locked(accountBookId, async (tx) => {
    // Recheck both users after acquiring the book lock. Deletion reserves a
    // user before external cleanup and cannot race a successful acceptance.
    const owner = await tx.userAccountBookLink.findFirstOrThrow({
      where: { accountBookId, role: "OWNER" },
      select: { userId: true },
    });
    const active = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "User" WHERE id IN (${owner.userId},${user.id}) AND NOT "deletionPending" ORDER BY id FOR SHARE`;
    if (active.length !== 2) throw new Error(invalid);
    const used = await tx.accountBookInvitation.deleteMany({
      where: { tokenHash, accountBookId, email, expiresAt: { gt: new Date() } },
    });
    if (!used.count) throw new Error(invalid);
    await tx.userAccountBookLink.createMany({
      data: [
        { userId: user.id, accountBookId, role: "VIEWER", invitedEmail: email },
      ],
      skipDuplicates: true,
    });
    return accountBookId;
  });
}
