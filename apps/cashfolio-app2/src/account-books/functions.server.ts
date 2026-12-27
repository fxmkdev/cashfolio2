import { notFound, rootRouteId } from "@tanstack/react-router";
import { prisma } from "../prisma.server";
import { ensureUser } from "../users/functions.server";

export async function ensureAuthorizedForAccountBookId(
  accountBookId: string,
  requiredRole?: "OWNER",
) {
  const user = await ensureUser();

  const link = await prisma.userAccountBookLink.findUnique({
    where: {
      userId_accountBookId: {
        userId: user.id,
        accountBookId,
      },
    },
  });

  if (!link) {
    throw notFound({ routeId: rootRouteId });
  }

  if (requiredRole && link.role !== requiredRole) {
    throw new Response("Forbidden", { status: 403 });
  }
  return link;
}
