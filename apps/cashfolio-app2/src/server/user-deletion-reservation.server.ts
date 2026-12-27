import { sharedBookImpact } from "../shared/users/user-deletion";
import { UserRole } from "../.prisma-client/enums";
import {
  lockAuthSubject,
  revokeAuthSubject,
} from "../auth/subject-revocation.server";
import {
  FINAL_ADMIN_MESSAGE,
  requireActiveAdmin,
  requireAnotherActiveAdmin,
  withAdminMutation,
} from "./admin-mutation.server";

export const SHARING_CHANGED =
  "Sharing changed. Reload the page and review which books will be deleted.";
export const sharedBooksOwned = {
  where: {
    role: "OWNER",
    accountBook: { userLinks: { some: { role: "VIEWER" } } },
  },
  select: { accountBookId: true },
} as const;

/** Commit the reservation before touching Logto; failed cleanup stays retryable. */
export function reserveUserDeletion(args: {
  externalId: string;
  currentAdminId?: string;
  sharedBookCount?: number;
  reviewedImpact?: string;
}): Promise<void> {
  return withAdminMutation(async (tx) => {
    if (args.currentAdminId) await requireActiveAdmin(tx, args.currentAdminId);
    const subjectHash = await lockAuthSubject(tx, args.externalId);
    await tx.$queryRaw`SELECT id FROM "User" WHERE "externalId" = ${args.externalId} FOR UPDATE`;
    const user = await tx.user.findUnique({
      include: {
        accountBookLinks: {
          where: sharedBooksOwned.where,
          select: {
            accountBookId: true,
            accountBook: {
              select: { _count: { select: { userLinks: true } } },
            },
          },
        },
      },
      where: { externalId: args.externalId },
    });
    // Logto-only users and completed retries still need a durable marker.
    if (!user) {
      await revokeAuthSubject(tx, subjectHash);
      return;
    }
    if (args.currentAdminId === user.id)
      throw new Error("You cannot delete yourself.");
    if (!user.deletionPending) {
      const shared = user.accountBookLinks ?? [];
      // Admins see an aggregate only. Owners see the impact on each shared book.
      const changed = args.currentAdminId
        ? shared.length !== (args.sharedBookCount ?? 0)
        : sharedBookImpact(
            shared.map((link) => ({
              id: link.accountBookId,
              viewerCount: link.accountBook._count.userLinks - 1,
            })),
          ) !== (args.reviewedImpact ?? "[]");
      if (changed) throw new Error(SHARING_CHANGED);
      if (user.roles.includes(UserRole.ADMIN)) {
        await requireAnotherActiveAdmin(
          tx,
          user.id,
          args.currentAdminId
            ? FINAL_ADMIN_MESSAGE
            : `${FINAL_ADMIN_MESSAGE} Appoint another Admin before deleting your Cashfolio account.`,
        );
      }
      await tx.user.update({
        where: { id: user.id },
        data: { deletionPending: true },
      });
    }
    await revokeAuthSubject(tx, subjectHash);
  });
}
