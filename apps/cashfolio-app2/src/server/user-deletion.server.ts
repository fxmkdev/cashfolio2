import type { LogtoContext } from "@logto/node";
import { Prisma } from "../.prisma-client/client";
import { ensureAuthenticated } from "@/auth/functions.server";
import { deleteLogtoUser } from "@/auth/logto-management.server";
import {
  withAdminMutation,
  DELETION_PENDING_MESSAGE,
} from "./admin-mutation.server";
import {
  reserveUserDeletion,
  UserDeletionConflict,
} from "./user-deletion-reservation.server";
import { createAppI18n } from "@/i18n";
import { resolveRequestLanguage } from "@/users/request-language.server";
import { destroyLogtoSession } from "@/auth/logto.server";
import { prisma } from "@/prisma.server";
import { ensureSameOriginRequest } from "@/security/same-origin.server";
import { planUserDeletionFromLinks } from "./user-deletion-plan";
import type { UserDeletionPreview } from "../shared/users/user-deletion";
import { deleteBookScopedRedisDataForAccountBooks } from "./user-deletion-redis.server";

function getAuthenticatedExternalId(context: LogtoContext): string {
  if (!context.claims?.sub) {
    throw new Error("No authenticated user subject.");
  }

  return context.claims.sub;
}

function getAuthenticatedDisplayName(context: LogtoContext): string | null {
  const claims =
    typeof context.claims === "object" && context.claims !== null
      ? (context.claims as Record<string, unknown>)
      : {};

  const displayName = claims.name ?? claims.username ?? claims.email;
  return typeof displayName === "string" && displayName.trim().length > 0
    ? displayName.trim()
    : null;
}

async function getUserAccountBookLinks(externalId: string) {
  return prisma.user.findUnique({
    where: { externalId },
    select: {
      id: true,
      accountBookLinks: {
        select: {
          role: true,
          accountBook: {
            select: {
              id: true,
              name: true,
              _count: {
                select: {
                  userLinks: true,
                },
              },
            },
          },
        },
        orderBy: {
          accountBook: {
            name: "asc",
          },
        },
      },
    },
  });
}

export async function getUserDeletionPreview(): Promise<UserDeletionPreview> {
  const context = await ensureAuthenticated({ allowDeletionPending: true });
  const externalId = getAuthenticatedExternalId(context);
  const user = await getUserAccountBookLinks(externalId);
  const plan = planUserDeletionFromLinks(user?.accountBookLinks ?? []);

  return {
    displayName: getAuthenticatedDisplayName(context),
    ...plan,
  };
}

export async function deleteApplicationUserData(args: {
  externalId: string;
}): Promise<string[]> {
  return withAdminMutation(async (tx) => {
    // Block new membership links before reading the user's current books.
    await tx.$queryRaw`SELECT id FROM "User" WHERE "externalId" = ${args.externalId} FOR UPDATE`;
    const user = await tx.user.findUnique({
      where: { externalId: args.externalId },
      select: {
        deletionPending: true,
        accountBookLinks: {
          where: { role: "OWNER" },
          select: { accountBookId: true, role: true },
        },
      },
    });
    if (!user) return [];
    if (!user.deletionPending) throw new Error(DELETION_PENDING_MESSAGE);

    const candidateIds = user.accountBookLinks
      .filter((link) => link.role === "OWNER")
      .map((link) => link.accountBookId)
      .sort();
    if (candidateIds.length > 0) {
      // Lock owned books in stable order before cascading membership deletion.
      await tx.$queryRaw(Prisma.sql`
        SELECT id FROM "AccountBook"
        WHERE id IN (${Prisma.join(candidateIds)}) ORDER BY id FOR UPDATE
      `);
    }
    if (candidateIds.length)
      await tx.accountBook.deleteMany({ where: { id: { in: candidateIds } } });
    await tx.user.deleteMany({ where: { externalId: args.externalId } });
    return candidateIds;
  });
}

export async function deleteUserData(args: {
  externalId: string;
  currentAdminId?: string;
  sharedBookCount?: number;
  reviewedImpact?: string;
}): Promise<void> {
  await reserveUserDeletion(args);
  // Never retry external effects as part of a rolled-back database transaction.
  await deleteLogtoUser(args.externalId);
  const deletedBookIds = await deleteApplicationUserData({
    externalId: args.externalId,
  });
  await deleteBookScopedRedisDataForAccountBooks(deletedBookIds);
}

export async function deleteAuthenticatedUser(
  reviewedImpact?: string,
): Promise<void> {
  const context = await ensureAuthenticated({ allowDeletionPending: true });
  await deleteUserData({
    externalId: getAuthenticatedExternalId(context),
    reviewedImpact,
  });
}

export async function handleUserDeletionRequest(
  request: Request,
): Promise<Response> {
  ensureSameOriginRequest(request);
  try {
    const reviewedImpact = request.headers
      .get("content-type")
      ?.startsWith("application/x-www-form-urlencoded")
      ? new URLSearchParams(await request.text()).get("sharedBookImpact")
      : null;
    await deleteAuthenticatedUser(reviewedImpact ?? undefined);
  } catch (error) {
    if (error instanceof UserDeletionConflict) {
      const language = await resolveRequestLanguage();
      const { t } = createAppI18n(language);
      const message =
        error.code === "finalAdmin"
          ? t("userDeletion:finalAdmin")
          : t("userDeletion:sharingChanged");
      return new Response(message, {
        status: 409,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "content-language": language,
        },
      });
    }
    throw error;
  }
  await destroyLogtoSession();

  return new Response(null, {
    status: 302,
    headers: {
      Location: "/user/delete?deleted=1",
    },
  });
}
