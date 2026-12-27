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

export class UserDeletionConflict extends Error {
  constructor(readonly code: "sharingChanged" | "finalAdmin") {
    super(
      code === "sharingChanged"
        ? "Sharing changed. Reload the page and review which books will be deleted."
        : `${FINAL_ADMIN_MESSAGE} Appoint another Admin before deleting your Cashfolio account.`,
    );
  }
}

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
      if (changed) throw new UserDeletionConflict("sharingChanged");
      if (user.roles.includes(UserRole.ADMIN)) {
        await requireAnotherActiveAdmin(
          tx,
          user.id,
          args.currentAdminId
            ? undefined
            : new UserDeletionConflict("finalAdmin"),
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
