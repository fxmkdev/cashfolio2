import {
  Prompt,
  type GetContextParameters,
  type LogtoConfig,
  type LogtoContext,
} from "@logto/node";
import { getCookie, getRequest, setCookie } from "@tanstack/react-start/server";
import { createAppI18n, type DisplayLanguage } from "../i18n";
import { ensureSameOriginRequest } from "../security/same-origin.server";
import { logtoUiLocales } from "../shared/navigation/logto-locales";
import { resolveDisplayLanguage } from "../users/language.server";
import {
  authenticateSessionClient,
  createSessionClient,
  hasUnexpiredClaims,
  getRefreshRecoveryData,
  isInvalidSessionCredential,
  LogtoSessionStorage,
} from "./logto-session-client.server";
import {
  createSession,
  readSessionData,
  revokeSession,
  saveSession,
  withSessionLock,
} from "./session-store.server";
import {
  hashSessionToken,
  isSessionCurrent,
  LEGACY_SESSION_COOKIE,
  SESSION_COOKIE,
} from "./session-policy.server";
import { provisionCallbackUser } from "./subject-revocation.server";

export type SessionAccessOptions = { allowDeletionPending?: boolean };

function authenticationLanguage(
  request: Request,
  preference: string | null = null,
) {
  return resolveDisplayLanguage(
    preference,
    request.headers.get("accept-language"),
  );
}

function authenticationUnavailable(language: DisplayLanguage) {
  const { t } = createAppI18n(language);
  return new Response(t("auth:unavailable"), { status: 503 });
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be set`);
  return value;
}

function getLogtoConfig(): LogtoConfig {
  return {
    endpoint: requireEnv("LOGTO_ENDPOINT"),
    appId: requireEnv("LOGTO_APP_ID"),
    appSecret: requireEnv("LOGTO_APP_SECRET"),
    scopes: ["email", "profile"],
  };
}

const cookieOptions = {
  secure: true,
  httpOnly: true,
  sameSite: "lax",
  path: "/",
} as const;

function clearCookie() {
  setCookie(SESSION_COOKIE, "", { ...cookieOptions, maxAge: 0 });
}

function writeCookie(session: { token: string; expiresAt: Date }) {
  setCookie(SESSION_COOKIE, session.token, {
    ...cookieOptions,
    maxAge: Math.max(
      0,
      Math.floor((session.expiresAt.getTime() - Date.now()) / 1000),
    ),
  });
  setCookie(LEGACY_SESSION_COOKIE, "", { ...cookieOptions, maxAge: 0 });
}

async function withAuthenticatedSession<T>(
  operation: (accessToken: string | null, context: LogtoContext) => Promise<T>,
  options: SessionAccessOptions = {},
): Promise<T | null> {
  const token = getCookie(SESSION_COOKIE);
  if (!hashSessionToken(token)) {
    if (token) clearCookie();
    return null;
  }
  type AuthenticationResult =
    | { kind: "anonymous"; clear: boolean }
    | { kind: "unavailable"; language: string | null }
    | {
        kind: "authenticated";
        language: string | null;
        accessToken: string | null;
        context: LogtoContext;
      };
  const result = await withSessionLock<AuthenticationResult>(
    token,
    async (tx, session) => {
      if (!session) return { kind: "anonymous", clear: true };
      if (!session.user) return { kind: "anonymous", clear: false };
      if (session.user.deletionPending && !options.allowDeletionPending) {
        return { kind: "anonymous", clear: false };
      }
      const previous = await readSessionData(session);
      const storage = new LogtoSessionStorage({ ...previous });
      let authenticated: Awaited<ReturnType<typeof authenticateSessionClient>>;
      try {
        // A pending deletion's server session authorizes only deletion retries.
        // Its Logto identity may already be gone after partial cleanup.
        authenticated =
          session.user.deletionPending && options.allowDeletionPending
            ? await (async () => {
                const client = createSessionClient(getLogtoConfig(), storage);
                return {
                  accessToken: null,
                  context: await client.getContext({ getAccessToken: false }),
                };
              })()
            : await authenticateSessionClient(getLogtoConfig(), storage);
      } catch (error) {
        if (isInvalidSessionCredential(error)) {
          await revokeSession(tx, session);
          return { kind: "anonymous", clear: true };
        }
        const recovery = getRefreshRecoveryData(previous, storage.data);
        if (recovery)
          await saveSession(
            tx,
            session,
            recovery,
            options.allowDeletionPending,
            false,
          );
        // Commit recovery before returning a 503; throwing here rolls it back.
        return { kind: "unavailable", language: session.user.language };
      }
      const { accessToken, context } = authenticated;
      if (
        !context.isAuthenticated ||
        context.claims?.sub !== session.user.externalId
      ) {
        await revokeSession(tx, session);
        return { kind: "anonymous", clear: true };
      }
      if (
        !(await saveSession(
          tx,
          session,
          storage.data,
          options.allowDeletionPending,
        ))
      ) {
        return { kind: "anonymous", clear: false };
      }
      return {
        kind: "authenticated",
        language: session.user.language,
        accessToken,
        context,
      };
    },
  );
  if (result.kind === "unavailable")
    throw authenticationUnavailable(
      authenticationLanguage(getRequest(), result.language),
    );
  if (result.kind === "anonymous") {
    if (result.clear) clearCookie();
    return null;
  }
  // Credentials are durable before any downstream work can fail.
  try {
    return await operation(result.accessToken, result.context);
  } catch {
    throw authenticationUnavailable(
      authenticationLanguage(getRequest(), result.language),
    );
  }
}

export async function getLogtoContext(
  _parameters: GetContextParameters = { getAccessToken: false },
  options?: SessionAccessOptions,
): Promise<LogtoContext> {
  return (
    (await withAuthenticatedSession(
      async (_accessToken, context) => context,
      options,
    )) ?? { isAuthenticated: false }
  );
}

export function getLogtoAccountSecurityUrl() {
  return new URL("/account/security", requireEnv("LOGTO_ENDPOINT")).toString();
}

export async function fetchLogtoAccountApi(
  pathname: string,
  init?: RequestInit,
) {
  const response = await withAuthenticatedSession(async (accessToken) => {
    if (!accessToken) return null;
    const headers = new Headers(init?.headers);
    headers.set("authorization", `Bearer ${accessToken}`);
    return fetch(new URL(pathname, requireEnv("LOGTO_ENDPOINT")), {
      ...init,
      headers,
      signal: AbortSignal.timeout(5_000),
    });
  });
  if (!response) {
    const { t } = createAppI18n(authenticationLanguage(getRequest()));
    throw new Response(t("auth:signInRequired"), { status: 401 });
  }
  return response;
}

async function startSignIn(signUp: boolean) {
  // The person signing in may differ from the previous session's user.
  const request = getRequest();
  const language = authenticationLanguage(request);
  const invitation =
    new URL(request.url).searchParams.get("invitation") === "1";
  let navigateToUrl = "/";
  const storage = new LogtoSessionStorage();
  const client = createSessionClient(getLogtoConfig(), storage, (url) => {
    navigateToUrl = url;
  });
  const session = await withSessionLock(
    getCookie(SESSION_COOKIE),
    async (tx, current) => {
      // Preserve deletion-only credentials when an ordinary route sends a
      // user with incomplete deletion back through sign-in.
      if (current?.user?.deletionPending) return null;
      const redirectUri = new URL(
        "/api/logto/callback",
        requireEnv("BASE_URL"),
      );
      try {
        await client.signIn({
          extraParams: { ui_locales: logtoUiLocales(language) },
          redirectUri: redirectUri.toString(),
          // A Logto SSO session can outlive the local session. Let the recipient switch identities.
          ...(invitation ? { prompt: [Prompt.Login, Prompt.Consent] } : {}),
          ...(signUp ? { interactionMode: "signUp" as const } : {}),
        });
      } catch {
        throw authenticationUnavailable(language);
      }
      await revokeSession(tx, current);
      const data = invitation
        ? { ...storage.data, returnToInvitation: true }
        : storage.data;
      return createSession(tx, data, null);
    },
  );
  if (!session)
    return new Response(null, {
      status: 302,
      headers: { Location: "/user/delete" },
    });
  writeCookie(session);
  return new Response(null, {
    status: 302,
    headers: { Location: navigateToUrl },
  });
}

export const handleLogtoSignIn = () => startSignIn(false);
export const handleLogtoSignUp = () => startSignIn(true);

export async function handleLogtoSignInCallback(request: Request) {
  const token = getCookie(SESSION_COOKIE);
  if (!hashSessionToken(token)) {
    const { t } = createAppI18n(authenticationLanguage(request));
    throw new Response(t("auth:sessionExpired"), { status: 400 });
  }
  const result = await withSessionLock(token, async (tx, pending) => {
    if (!pending || pending.userId) return null;
    const pendingData = await readSessionData(pending);
    const invitation =
      "returnToInvitation" in pendingData &&
      pendingData.returnToInvitation === true;
    if ("returnToInvitation" in pendingData)
      delete pendingData.returnToInvitation;
    const storage = new LogtoSessionStorage(pendingData);
    const client = createSessionClient(getLogtoConfig(), storage);
    const url = new URL(request.url);
    const callbackUri = new URL(
      `${url.pathname}${url.search}`,
      requireEnv("BASE_URL"),
    ).toString();
    try {
      await client.handleSignInCallback(callbackUri);
    } catch {
      await revokeSession(tx, pending);
      return null;
    }
    const context = await client.getContext({ getAccessToken: false });
    if (
      !isSessionCurrent(pending) ||
      !context.isAuthenticated ||
      !context.claims ||
      !hasUnexpiredClaims(context.claims)
    ) {
      await revokeSession(tx, pending);
      return null;
    }
    const user = await provisionCallbackUser(tx, context.claims.sub);
    await revokeSession(tx, pending);
    if (!user) return null;
    return { ...(await createSession(tx, storage.data, user.id)), invitation };
  });
  if (!result) {
    clearCookie();
    const { t } = createAppI18n(authenticationLanguage(request));
    throw new Response(t("auth:sessionInvalid"), { status: 400 });
  }
  writeCookie(result);
  return new Response(null, {
    status: 302,
    headers: { Location: result.invitation ? "/invitation" : "/" },
  });
}

export async function handleLogtoSignOut(request: Request) {
  const baseUrl = requireEnv("BASE_URL");
  ensureSameOriginRequest(request, { baseUrl });
  const data = await withSessionLock(
    getCookie(SESSION_COOKIE),
    async (tx, session) => {
      const data = session ? await readSessionData(session) : {};
      await revokeSession(tx, session);
      return data;
    },
  );
  // Commit revocation before fallible provider operations or cookie clearing.
  clearCookie();
  let navigateToUrl = "/";
  try {
    const client = createSessionClient(
      getLogtoConfig(),
      new LogtoSessionStorage(data),
      (url) => {
        navigateToUrl = url;
      },
    );
    await client.signOut(new URL("/", baseUrl).toString());
  } catch {
    navigateToUrl = "/";
  }
  return new Response(null, {
    status: 302,
    headers: { Location: navigateToUrl },
  });
}

export async function destroyLogtoSession() {
  await withSessionLock(getCookie(SESSION_COOKIE), async (tx, session) =>
    revokeSession(tx, session),
  );
  clearCookie();
}
