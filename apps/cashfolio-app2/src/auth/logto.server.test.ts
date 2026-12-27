import {
  afterEach,
  assert,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  hashSessionToken,
  isSessionCurrent,
  newSessionToken,
  nextIdleDeadline,
  SESSION_COOKIE,
  sessionDeadlines,
} from "./session-policy.server";
import {
  closeTestProviders,
  createTestProvider,
  makeIdToken,
  providerEndpoint,
} from "./logto-test-provider";

const mocks = vi.hoisted(() => ({
  request: new Request("https://app.example.test"),
  cookie: undefined as string | undefined,
  setCookie: vi.fn(),
  lock: vi.fn(),
  create: vi.fn(),
  read: vi.fn(),
  revoke: vi.fn(),
  save: vi.fn(),
  rows: new Map<string, any>(),
  user: {
    id: "user-1",
    externalId: "external-1",
    deletionPending: false,
    language: "en",
  },
  tx: {
    user: { createMany: vi.fn(), findUniqueOrThrow: vi.fn() },
    authSubjectRevocation: { findUnique: vi.fn() },
    $queryRaw: vi.fn(),
  },
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => mocks.request,
  getCookie: (name: string) =>
    name === "__Host-cashfolio-session" ? mocks.cookie : "legacy-cookie",
  setCookie: mocks.setCookie,
}));
vi.mock("./session-store.server", () => ({
  withSessionLock: mocks.lock,
  createSession: mocks.create,
  readSessionData: mocks.read,
  revokeSession: mocks.revoke,
  saveSession: mocks.save,
}));
import {
  destroyLogtoSession,
  fetchLogtoAccountApi,
  getLogtoAccountSecurityUrl,
  getLogtoContext,
  handleLogtoSignIn,
  handleLogtoSignInCallback,
  handleLogtoSignOut,
  handleLogtoSignUp,
} from "./logto.server";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.request = new Request("https://app.example.test");
  vi.stubEnv("ENABLED_UI_LANGUAGES", "en,de");
  mocks.cookie = undefined;
  mocks.rows.clear();
  mocks.user.deletionPending = false;
  for (const [name, value] of Object.entries({
    LOGTO_ENDPOINT: providerEndpoint,
    LOGTO_APP_ID: "test-app",
    LOGTO_APP_SECRET: "test-secret",
    BASE_URL: "https://app.example.test",
  }))
    vi.stubEnv(name, value);
  mocks.setCookie.mockImplementation((name, value) => {
    if (name === SESSION_COOKIE) mocks.cookie = value || undefined;
  });
  mocks.lock.mockImplementation(async (token, operation) => {
    const row = mocks.rows.get(token);
    if (row && !isSessionCurrent(row)) mocks.rows.delete(token);
    return operation(mocks.tx, mocks.rows.get(token) ?? null);
  });
  mocks.create.mockImplementation(async (_tx, data, userId) => {
    const token = newSessionToken();
    const row = {
      id: token,
      tokenHash: hashSessionToken(token),
      data: structuredClone(data),
      userId,
      user: userId ? mocks.user : null,
      ...sessionDeadlines(new Date(), !!userId),
    };
    mocks.rows.set(token, row);
    return { token, expiresAt: row.expiresAt };
  });
  mocks.read.mockImplementation(async (row) => structuredClone(row.data));
  mocks.revoke.mockImplementation(async (_tx, row) => {
    if (row) mocks.rows.delete(row.id);
  });
  mocks.save.mockImplementation(
    async (_tx, row, data, allowPending, renewIdle = true) => {
      if (
        !mocks.rows.has(row.id) ||
        !isSessionCurrent(row) ||
        (row.user.deletionPending && !allowPending)
      )
        return false;
      row.data = structuredClone(data);
      if (renewIdle) row.idleExpiresAt = nextIdleDeadline(row.expiresAt);
      return true;
    },
  );
  mocks.tx.user.findUniqueOrThrow.mockResolvedValue(mocks.user);
});
afterEach(() => {
  closeTestProviders();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function expectAuthError(
  result: Promise<unknown>,
  status: number,
  message: string,
) {
  const response = await result.then(
    () => assert.fail("Expected authentication to reject"),
    (error: unknown) => error,
  );
  assert(response instanceof Response);
  expect(response.status).toBe(status);
  expect(await response.text()).toBe(message);
}

async function login() {
  const response = await handleLogtoSignIn();
  const pendingToken = mocks.cookie!;
  const authorization = new URL(response.headers.get("location")!);
  const state = authorization.searchParams.get("state");
  const callback = await handleLogtoSignInCallback(
    new Request(
      `https://app.example.test/api/logto/callback?state=${state}&code=code`,
    ),
  );
  return {
    token: mocks.cookie!,
    pendingToken,
    location: callback.headers.get("location"),
    prompt: authorization.searchParams.getAll("prompt"),
  };
}
const signOutRequest = () =>
  new Request("https://app.example.test/api/logto/sign-out", {
    method: "POST",
    headers: { origin: "https://app.example.test" },
  });

describe("server-backed Logto authentication", () => {
  it.each([
    ["en,es", "es-419", "es en"],
    ["en,de,es", "es-ES", "es en"],
    ["en,de", "es-MX", "en"],
    ["en,de", "fr-CH, de-AT;q=0.8", "de en"],
    ["en,de", "de;q=0, fr", "en"],
    ["en", "de-CH", "en"],
  ])(
    "requests enabled Logto locales for %s and %s",
    async (enabled, header, expected) => {
      createTestProvider();
      vi.stubEnv("ENABLED_UI_LANGUAGES", enabled);
      mocks.request.headers.set("accept-language", header);
      for (const start of [handleLogtoSignIn, handleLogtoSignUp]) {
        const response = await start();
        const url = new URL(response.headers.get("location")!);
        expect(url.searchParams.getAll("ui_locales")).toEqual([expected]);
      }
    },
  );
  it("localizes discovery outages without replacing the current session", async () => {
    createTestProvider();
    const { token } = await login();
    // Use an endpoint outside the SDK's discovery cache.
    vi.stubEnv("LOGTO_ENDPOINT", "https://unavailable.example.test");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    mocks.request.headers.set("accept-language", "de-CH");
    mocks.setCookie.mockClear();
    await expectAuthError(
      handleLogtoSignUp(),
      503,
      "Die Authentifizierung ist vorübergehend nicht verfügbar. Bitte versuchen Sie es erneut.",
    );
    expect(mocks.rows.has(token)).toBe(true);
    expect(mocks.setCookie).not.toHaveBeenCalled();
  });
  it("rejects missing/malformed/legacy cookies without consulting storage", async () => {
    for (const value of [undefined, "legacy.encrypted", "invalid"]) {
      mocks.cookie = value;
      expect((await getLogtoContext()).isAuthenticated).toBe(false);
    }
    expect(mocks.lock).not.toHaveBeenCalled();
  });
  it("requires a fresh login for invitations and preserves the fixed return path", async () => {
    createTestProvider();
    const initial = await login();
    expect(initial.prompt).toEqual(["consent"]);
    mocks.request = new Request(
      "https://app.example.test/api/logto/sign-in?invitation=1&returnTo=https://example.org",
    );
    expect(await login()).toMatchObject({
      prompt: ["login consent"],
      location: "/invitation",
    });
    expect(mocks.rows.has(initial.token)).toBe(false);
    expect((await getLogtoContext()).claims).toMatchObject({
      email: "external-1@example.test",
      email_verified: true,
    });
  });
  it("rotates verified callback credentials and rejects pending cookie replay", async () => {
    createTestProvider();
    const { token, pendingToken } = await login();
    expect(token).not.toBe(pendingToken);
    expect(mocks.rows.has(pendingToken)).toBe(false);
    expect((await getLogtoContext()).isAuthenticated).toBe(true);
    expect(mocks.setCookie).toHaveBeenCalledWith(
      SESSION_COOKIE,
      token,
      expect.objectContaining({
        secure: true,
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      }),
    );
    mocks.cookie = pendingToken;
    expect((await getLogtoContext()).isAuthenticated).toBe(false);
  });
  it("revokes a copied cookie before remote logout and rejects its replay", async () => {
    createTestProvider();
    const { token } = await login();
    await handleLogtoSignOut(signOutRequest());
    expect(mocks.rows.has(token)).toBe(false);
    mocks.cookie = token;
    expect((await getLogtoContext()).isAuthenticated).toBe(false);
  });
  it("finishes local logout despite a provider outage, but preserves cookies if DB revocation fails", async () => {
    createTestProvider();
    const { token } = await login();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect((await handleLogtoSignOut(signOutRequest())).status).toBe(302);
    expect(mocks.rows.has(token)).toBe(false);
    mocks.cookie = token;
    mocks.setCookie.mockClear();
    mocks.lock.mockRejectedValueOnce(new Error("database down"));
    await expect(handleLogtoSignOut(signOutRequest())).rejects.toThrow(
      "database down",
    );
    expect(mocks.setCookie).not.toHaveBeenCalled();
  });
  it("falls back home if remote sign-out cannot be constructed", async () => {
    createTestProvider();
    const { token } = await login();
    vi.stubEnv("LOGTO_APP_SECRET", "");
    expect(
      (await handleLogtoSignOut(signOutRequest())).headers.get("location"),
    ).toBe("/");
    expect(mocks.rows.has(token)).toBe(false);
  });
  it.each(["expiresAt", "idleExpiresAt"])(
    "rejects a saved cookie at %s",
    async (field) => {
      createTestProvider();
      const { token } = await login();
      mocks.rows.get(token)[field] = new Date(0);
      expect((await getLogtoContext()).isAuthenticated).toBe(false);
    },
  );
  it("keeps pending state intact when authentication status is queried", async () => {
    createTestProvider();
    await handleLogtoSignUp();
    const pending = mocks.cookie;
    expect((await getLogtoContext()).isAuthenticated).toBe(false);
    expect(mocks.cookie).toBe(pending);
    await destroyLogtoSession();
    expect(mocks.rows.has(pending!)).toBe(false);
  });
  it("rejects invalid/expired callbacks and does not create users", async () => {
    createTestProvider();
    await expectAuthError(
      handleLogtoSignInCallback(
        new Request("https://app.example.test/api/logto/callback", {
          headers: { "accept-language": "de-AT" },
        }),
      ),
      400,
      "Die Anmeldesitzung ist abgelaufen. Bitte melden Sie sich erneut an.",
    );
    await handleLogtoSignIn();
    const pending = mocks.cookie!;
    await expectAuthError(
      handleLogtoSignInCallback(
        new Request(
          "https://app.example.test/api/logto/callback?state=wrong&code=code",
        ),
      ),
      400,
      "Sign-in session expired or invalid. Please sign in again.",
    );
    expect(mocks.cookie).toBeUndefined();
    expect(mocks.rows.has(pending)).toBe(false);
    expect(mocks.tx.user.createMany).not.toHaveBeenCalled();
  });
  it("denies normal access during deletion but preserves deletion-only retries after Logto is gone", async () => {
    createTestProvider();
    const { token } = await login();
    mocks.user.deletionPending = true;
    mocks.rows.get(token).data.idToken = makeIdToken(-120);
    expect((await getLogtoContext()).isAuthenticated).toBe(false);
    expect(mocks.cookie).toBe(token);
    expect((await handleLogtoSignIn()).headers.get("location")).toBe(
      "/user/delete",
    );
    expect(mocks.cookie).toBe(token);
    expect(
      (await getLogtoContext(undefined, { allowDeletionPending: true }))
        .isAuthenticated,
    ).toBe(true);
    mocks.rows.delete(token); // User FK cascade after successful deletion.
    mocks.cookie = token;
    expect(
      (await getLogtoContext(undefined, { allowDeletionPending: true }))
        .isAuthenticated,
    ).toBe(false);
  });
  it("refreshes expired ID claims and revokes rejected refresh credentials", async () => {
    const provider = createTestProvider();
    const { token } = await login();
    mocks.rows.get(token).data.idToken = makeIdToken(-120);
    expect((await getLogtoContext()).isAuthenticated).toBe(true);
    mocks.rows.get(token).data.idToken = makeIdToken(-120);
    provider.options.refreshError = true;
    expect((await getLogtoContext()).isAuthenticated).toBe(false);
    expect(mocks.rows.has(token)).toBe(false);
  });
  it("fails closed on a temporary token-provider outage without revoking a retryable session", async () => {
    const provider = createTestProvider();
    const { token } = await login();
    mocks.rows.get(token).data.idToken = makeIdToken(-120);
    provider.options.unavailable = true;
    mocks.request.headers.set("accept-language", "de-CH");
    await expectAuthError(
      getLogtoContext(),
      503,
      "Authentication is temporarily unavailable. Please try again.",
    );
    expect(mocks.rows.has(token)).toBe(true);
  });
  it.each([false, true])(
    "commits rotated refresh recovery after JWKS failure (expired ID: %s)",
    async (expiredId) => {
      const provider = createTestProvider({ rotateRefreshTokens: true });
      const { token } = await login();
      const row = mocks.rows.get(token);
      row.data.idToken = makeIdToken(expiredId ? -120 : 3600);
      row.data.accessToken = JSON.stringify({
        "@": {
          token: "old-access",
          scope: "openid profile email",
          expiresAt: 0,
        },
      });
      const previous = structuredClone(row.data);
      const idleExpiresAt = row.idleExpiresAt;
      const expiresAt = row.expiresAt;
      provider.options.jwksUnavailable = true;
      let committed = false;
      const original = mocks.lock.getMockImplementation()!;
      mocks.lock.mockImplementationOnce(async (...args) => {
        const result = await original(...args);
        committed = true;
        return result;
      });
      await expect(getLogtoContext()).rejects.toMatchObject({ status: 503 });
      expect(committed).toBe(true);
      expect(row.data).toEqual({
        idToken: previous.idToken,
        refreshToken: "test-refresh-2",
      });
      expect(row.idleExpiresAt).toBe(idleExpiresAt);
      expect(row.expiresAt).toBe(expiresAt);
      provider.options.jwksUnavailable = false;
      expect((await getLogtoContext()).isAuthenticated).toBe(true);
      expect(
        provider.tokenRequests.slice(1).map((r) => r.refreshToken),
      ).toEqual(["test-refresh-1", "test-refresh-2"]);
    },
  );
  it.each(["invalidSignature", "invalidAudience"] as const)(
    "revokes on definitive %s failure rather than persisting recovery",
    async (failure) => {
      const provider = createTestProvider({ rotateRefreshTokens: true });
      const { token } = await login();
      mocks.rows.get(token).data.idToken = makeIdToken(-120);
      provider.options[failure] = true;
      expect((await getLogtoContext()).isAuthenticated).toBe(false);
      expect(mocks.rows.has(token)).toBe(false);
    },
  );
  it("keeps verified rotated credentials when downstream Account API work fails", async () => {
    const provider = createTestProvider({ rotateRefreshTokens: true });
    const { token } = await login();
    const row = mocks.rows.get(token);
    row.data.idToken = makeIdToken(-120);
    provider.options.accountApiUnavailable = true;
    await expect(fetchLogtoAccountApi("/api/my-account")).rejects.toMatchObject(
      { status: 503 },
    );
    expect(row.data.refreshToken).toBe("test-refresh-2");
    expect((await getLogtoContext()).isAuthenticated).toBe(true);
    expect(provider.tokenRequests).toHaveLength(2);
  });
  it.each([
    { cachedInitiallyValid: true, upstreamStatus: 200 },
    { cachedInitiallyValid: true, upstreamStatus: 401 },
    { cachedInitiallyValid: false, upstreamStatus: 200 },
  ])(
    "captures the downstream token under lock (cached valid: $cachedInitiallyValid, upstream: $upstreamStatus)",
    async ({ cachedInitiallyValid, upstreamStatus }) => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-10-28T12:00:00Z"));
      const provider = createTestProvider({
        rotateRefreshTokens: true,
        accountApiStatus: upstreamStatus,
      });
      const { token } = await login();
      const row = mocks.rows.get(token);
      row.data.accessToken = JSON.stringify({
        "@": {
          token: "cached-near-expiry",
          scope: "openid profile email",
          expiresAt: Date.now() / 1000 + (cachedInitiallyValid ? 1 : -1),
        },
      });
      const originalLock = mocks.lock.getMockImplementation()!;
      let lockHeld = false;
      let advanceAtCommit = true;
      mocks.lock.mockImplementation(async (...args) => {
        lockHeld = true;
        try {
          const result = await originalLock(...args);
          // Persistence has finished, but downstream HTTP work has not started.
          if (advanceAtCommit) {
            advanceAtCommit = false;
            vi.setSystemTime(Date.now() + 2_000);
          }
          return result;
        } finally {
          lockHeld = false;
        }
      });
      provider.options.afterTokenExchange = async () => {
        expect(lockHeld).toBe(true);
      };

      const response = await fetchLogtoAccountApi("/api/my-account");
      expect(response.status).toBe(upstreamStatus);
      expect(provider.accountApiAuthorizations).toEqual([
        cachedInitiallyValid
          ? "Bearer cached-near-expiry"
          : "Bearer test-access",
      ]);
      expect(provider.tokenRequests).toHaveLength(cachedInitiallyValid ? 1 : 2);
      expect(row.data.refreshToken).toBe(
        cachedInitiallyValid ? "test-refresh-1" : "test-refresh-2",
      );
      expect(lockHeld).toBe(false);

      provider.options.accountApiStatus = 200;
      const nextResponse = await fetchLogtoAccountApi("/api/my-account");
      expect(nextResponse.status).toBe(200);
      expect(provider.accountApiAuthorizations[1]).toBe("Bearer test-access");
      expect(provider.tokenRequests).toHaveLength(2);
      expect(provider.tokenRequests[1].refreshToken).toBe("test-refresh-1");
      expect(row.data.refreshToken).toBe("test-refresh-2");
      const context = await getLogtoContext();
      expect(context.isAuthenticated).toBe(true);
      expect(context).not.toHaveProperty("accessToken");
      expect(provider.tokenRequests).toHaveLength(2);
    },
  );
  it.each(["expiresAt", "idleExpiresAt", "logout", "deletion"] as const)(
    "cannot recover over concurrent %s",
    async (change) => {
      const provider = createTestProvider({ rotateRefreshTokens: true });
      const { token } = await login();
      const row = mocks.rows.get(token);
      row.data.idToken = makeIdToken(-120);
      const previous = structuredClone(row.data);
      provider.options.jwksUnavailable = true;
      provider.options.afterTokenExchange = async () => {
        if (change === "logout") mocks.rows.delete(token);
        else if (change === "deletion") row.user.deletionPending = true;
        else row[change] = new Date(0);
      };
      await expect(getLogtoContext()).rejects.toMatchObject({ status: 503 });
      expect(row.data).toEqual(previous);
      provider.options.afterTokenExchange = undefined;
      provider.options.jwksUnavailable = false;
      expect((await getLogtoContext()).isAuthenticated).toBe(false);
    },
  );
  it("fails closed when recovery cannot be written to the database", async () => {
    const provider = createTestProvider({ rotateRefreshTokens: true });
    const { token } = await login();
    const row = mocks.rows.get(token);
    row.data.idToken = makeIdToken(-120);
    const previous = structuredClone(row.data);
    provider.options.jwksUnavailable = true;
    mocks.save.mockRejectedValueOnce(
      new Error("recovery database unavailable"),
    );
    await expect(getLogtoContext()).rejects.toThrow(
      "recovery database unavailable",
    );
    expect(row.data).toEqual(previous);
  });
  it("rejects callbacks for permanently revoked subjects without issuing a session", async () => {
    createTestProvider();
    mocks.tx.authSubjectRevocation.findUnique.mockResolvedValue({
      revokedAt: new Date(),
    });
    await expect(login()).rejects.toMatchObject({ status: 400 });
    expect(mocks.tx.user.createMany).not.toHaveBeenCalled();
    expect(mocks.rows.size).toBe(0);
  });
  it("does not accept a session whose subject changed or whose persistence failed", async () => {
    createTestProvider();
    const { token } = await login();
    mocks.save.mockResolvedValueOnce(false);
    expect((await getLogtoContext()).isAuthenticated).toBe(false);
    mocks.rows.get(token).data.idToken = makeIdToken(3600, "another-user");
    expect((await getLogtoContext()).isAuthenticated).toBe(false);
    expect(mocks.rows.has(token)).toBe(false);
  });
  it("requires authentication for Account API calls and guards logout origin", async () => {
    mocks.request.headers.set("accept-language", "de");
    await expectAuthError(
      fetchLogtoAccountApi("/api/my-account"),
      401,
      "Bitte melden Sie sich an, um fortzufahren.",
    );
    expect(getLogtoAccountSecurityUrl()).toBe(
      `${providerEndpoint}/account/security`,
    );
    await expect(
      handleLogtoSignOut(
        new Request("https://app.example.test", {
          method: "POST",
          headers: { origin: "https://evil.example.test" },
        }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(mocks.lock).not.toHaveBeenCalled();
  });
});
