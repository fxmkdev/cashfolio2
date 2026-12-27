import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { copyArtifact, startArtifact } from "./artifact-test-support.ts";
import { startOidcFixture } from "./artifact-oidc-fixture.ts";

type ArtifactServer = Awaited<ReturnType<typeof startArtifact>>;
const sessionName = "__Host-cashfolio-session";

function assertNoStore(response: Response, status: number) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("cache-control"), "no-store");
}

function sessionCookie(response: Response) {
  const cookies = response.headers.getSetCookie();
  assert.equal(
    cookies.length,
    2,
    "Session and legacy cookies must stay separate",
  );
  const cookie = cookies.find((value) => value.startsWith(`${sessionName}=`));
  assert(cookie);
  assert.match(cookie, /; Path=\//i);
  assert.match(cookie, /; Secure/i);
  assert.match(cookie, /; HttpOnly/i);
  assert.match(cookie, /; SameSite=Lax/i);
  assert(
    cookies.some(
      (value) => /^logtoCookies=;/.test(value) && /Max-Age=0/i.test(value),
    ),
  );
  return cookie.split(";")[0];
}

async function assertAnonymousResponses({ request }: ArtifactServer) {
  // An E2E identity cookie must never bypass normal authentication.
  const anonymous = await request("/", {
    headers: { cookie: "cashfolio-e2e-external-id=artifact-user" },
  });
  assert([302, 307].includes(anonymous.status));
  assert.equal(anonymous.headers.get("location"), "/api/logto/sign-in");
  assert.equal(anonymous.headers.get("cache-control"), "no-store");
  const signOut = await request("/api/logto/sign-out");
  assertNoStore(signOut, 405);
  assert.equal(signOut.headers.get("allow"), "POST");

  // Deletion clears the session before redirecting to this confirmation.
  const confirmation = await request("/user/delete?deleted=1", {
    headers: { "accept-language": "de-CH" },
    redirect: "follow", // The router normalizes the search parameter.
  });
  assert.equal(confirmation.status, 200);
  const html = await confirmation.text();
  assert(html.includes('<html lang="de"'));
  assert(html.includes("<title>Cashfolio-Konto gelöscht · Cashfolio</title>"));
  assert.match(html, /<h1\b[^>]*>Cashfolio-Konto gelöscht<\/h1>/);
}

async function assertPageLanguage(
  { request }: ArtifactServer,
  language: "en" | "de",
  cookie?: string,
) {
  const response = await request("/missing/page/unknown/extra", {
    headers: { "accept-language": "de-CH", ...(cookie && { cookie }) },
  });
  assert.equal(response.status, 404);
  const html = await response.text();
  assert(html.includes(`<html lang="${language}"`));
  assert.match(
    html,
    language === "de"
      ? /<h1\b[^>]*>Seite nicht gefunden<\/h1>/
      : /<h1\b[^>]*>Page Not Found<\/h1>/,
  );
}

async function signIn(
  { baseUrl, request }: ArtifactServer,
  providerEndpoint: string,
  action: "sign-in" | "sign-up",
  language: "en" | "de",
) {
  const response = await request(`/api/logto/${action}`, {
    headers: { "accept-language": "de-CH" },
  });
  assertNoStore(response, 302);
  const authorization = new URL(response.headers.get("location")!);
  assert.equal(authorization.origin, providerEndpoint);
  assert.equal(authorization.pathname, "/authorize");
  assert.deepEqual(authorization.searchParams.getAll("ui_locales"), [
    language === "de" ? "de en" : "en",
  ]);
  assert.equal(
    authorization.searchParams.get("redirect_uri"),
    `${baseUrl}/api/logto/callback`,
  );
  assert.equal(authorization.searchParams.get("client_id"), "artifact-app");
  assert(authorization.searchParams.get("state"));
  assert(authorization.searchParams.get("code_challenge"));
  if (action === "sign-up")
    assert.equal(authorization.searchParams.get("interaction_mode"), "signUp");
  return {
    pendingCookie: sessionCookie(response),
    state: authorization.searchParams.get("state")!,
  };
}

async function assertCallbackErrors(
  server: ArtifactServer,
  providerEndpoint: string,
  language: "en" | "de",
) {
  const headers = { "accept-language": "de-CH" };
  const expired = await server.request("/api/logto/callback?code=invalid", {
    headers,
  });
  assertNoStore(expired, 400);
  assert.equal(
    await expired.text(),
    language === "de"
      ? "Die Anmeldesitzung ist abgelaufen. Bitte melden Sie sich erneut an."
      : "Sign-in session expired. Please sign in again.",
  );

  const pending = await signIn(server, providerEndpoint, "sign-in", language);
  const invalid = await server.request(
    "/api/logto/callback?state=wrong&code=invalid",
    {
      headers: { ...headers, cookie: pending.pendingCookie },
    },
  );
  assertNoStore(invalid, 400);
  assert.equal(
    await invalid.text(),
    language === "de"
      ? "Die Anmeldesitzung ist abgelaufen oder ungültig. Bitte melden Sie sich erneut an."
      : "Sign-in session expired or invalid. Please sign in again.",
  );
  assertSessionCleared(invalid);
}

async function completeCallback(
  { request }: ArtifactServer,
  pending: Awaited<ReturnType<typeof signIn>>,
  action: string,
) {
  const response = await request(
    `/api/logto/callback?${new URLSearchParams({
      state: pending.state,
      code: `artifact-${action}`,
    })}`,
    { headers: { cookie: pending.pendingCookie } },
  );
  assertNoStore(response, 302);
  assert.equal(response.headers.get("location"), "/");
  const cookie = sessionCookie(response);
  assert.notEqual(
    cookie,
    pending.pendingCookie,
    "Callback must rotate the session",
  );
  const authenticated = await request("/", { headers: { cookie } });
  assert([302, 307].includes(authenticated.status));
  assert.equal(authenticated.headers.get("location"), "/account-books/new");
  assert.equal(authenticated.headers.get("cache-control"), "no-store");
  return cookie;
}

async function assertSignOut(
  { baseUrl, request }: ArtifactServer,
  providerEndpoint: string,
  cookie: string,
) {
  const response = await request("/api/logto/sign-out", {
    method: "POST",
    headers: { cookie, origin: baseUrl },
  });
  assertNoStore(response, 302);
  const location = new URL(response.headers.get("location")!, baseUrl);
  assert.equal(location.origin, providerEndpoint);
  assert.equal(location.pathname, "/logout");
  assert.equal(
    location.searchParams.get("post_logout_redirect_uri"),
    `${baseUrl}/`,
  );
  assertSessionCleared(response);
  const replay = await request("/", { headers: { cookie } });
  assert([302, 307].includes(replay.status));
  assert.equal(replay.headers.get("location"), "/api/logto/sign-in");
  assert.equal(replay.headers.get("cache-control"), "no-store");
}

function assertSessionCleared(response: Response) {
  const cleared = response.headers
    .getSetCookie()
    .find((value) => value.startsWith(`${sessionName}=`));
  assert(cleared && /Max-Age=0/i.test(cleared));
}

test(
  "normal standalone HTTP authentication preserves redirects, cookies and revocation",
  { timeout: 60_000 },
  async (t) => {
    const databaseUrl = new URL(process.env.ARTIFACT_AUTH_DATABASE_URL ?? "");
    assert(["postgresql:", "postgres:"].includes(databaseUrl.protocol));
    assert(
      ["127.0.0.1", "localhost"].includes(databaseUrl.hostname),
      "Artifact auth requires an explicit disposable loopback database",
    );
    const directory = await copyArtifact(t, ".output");
    const provider = await startOidcFixture(t);
    const env = {
      DATABASE_URL: databaseUrl.href,
      SESSION_SECRET: randomBytes(32).toString("hex"),
      LOGTO_ENDPOINT: provider.endpoint,
      LOGTO_APP_ID: "artifact-app",
      LOGTO_APP_SECRET: "artifact-secret",
    };
    const englishOnly = await startArtifact(t, directory, env);
    await assertCallbackErrors(englishOnly, provider.endpoint, "en");
    const server = await startArtifact(t, directory, {
      ...env,
      ENABLED_UI_LANGUAGES: "en,de",
    });
    await assertAnonymousResponses(server);
    await assertCallbackErrors(server, provider.endpoint, "de");
    // Before launch, anonymous visitors follow their browser while newly
    // provisioned users have an explicit English preference.
    await assertPageLanguage(server, "de");
    for (const action of ["sign-in", "sign-up"] as const) {
      const pending = await signIn(server, provider.endpoint, action, "de");
      const cookie = await completeCallback(server, pending, action);
      await assertPageLanguage(server, "en", cookie);
      await assertSignOut(server, provider.endpoint, cookie);
      await assertPageLanguage(server, "de", cookie);
    }
    assert(provider.requests.includes("/token"));
    assert(provider.requests.includes("/jwks"));
  },
);
