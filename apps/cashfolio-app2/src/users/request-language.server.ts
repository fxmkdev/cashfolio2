import {
  getCookie,
  getRequest,
  setResponseHeader,
} from "@tanstack/react-start/server";
import {
  hashSessionToken,
  isSessionCurrent,
  SESSION_COOKIE,
} from "../auth/session-policy.server";
import {
  enabledLanguages,
  resolveDisplayLanguage,
  signupLanguage,
} from "./language.server";

// Presentation only. Reading a preference must never renew a session, trigger
// a sign-in redirect or require a Logto token refresh on an anonymous page.
async function readPreference() {
  if (__E2E_BUILD__) {
    const { getE2EAuthenticationContext } = await import("../e2e/auth.server");
    const context = getE2EAuthenticationContext();
    if (context?.claims) {
      const { prisma } = await import("../prisma.server");
      const user = await prisma.user.findUnique({
        where: { externalId: context.claims.sub },
        select: { language: true, deletionPending: true },
      });
      if (!user) return signupLanguage();
      return user.deletionPending ? null : user.language;
    }
  }
  const tokenHash = hashSessionToken(getCookie(SESSION_COOKIE));
  if (!tokenHash) return null;
  const { prisma } = await import("../prisma.server");
  const session = await prisma.authSession.findUnique({
    where: { tokenHash },
    select: {
      expiresAt: true,
      idleExpiresAt: true,
      user: { select: { language: true, deletionPending: true } },
    },
  });
  if (
    !session?.user ||
    session.user.deletionPending ||
    !isSessionCurrent(session)
  )
    return null;
  return session.user.language;
}

export async function resolveRequestLanguage() {
  const enabled = enabledLanguages();
  if (enabled.length === 1) return "en";
  setResponseHeader("Cache-Control", "private, no-store");
  const header = getRequest().headers.get("accept-language");
  // A lookup failure must not prevent the standalone 404 from rendering.
  const preference = await readPreference().catch(() => "en");
  return resolveDisplayLanguage(preference, header, enabled);
}
