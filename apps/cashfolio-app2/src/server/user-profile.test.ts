import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const createServerFn = vi.hoisted(() =>
  vi.fn(() => {
    let validate: ((data: unknown) => unknown) | undefined;
    const chain = {
      validator: vi.fn((validator: (data: unknown) => unknown) => {
        validate = validator;
        return chain;
      }),
      handler: vi.fn((handler: ({ data }: { data: unknown }) => unknown) => {
        return async (args?: { data: unknown }) => {
          const inputData = args && "data" in args ? args.data : undefined;
          const validatedData = validate ? validate(inputData) : inputData;
          return handler({ data: validatedData });
        };
      }),
    };
    return chain;
  }),
);

const ensureAuthenticated = vi.hoisted(() => vi.fn());
const ensureUser = vi.hoisted(() => vi.fn());
const fetchLogtoAccountApi = vi.hoisted(() => vi.fn());
const getLogtoAccountSecurityUrl = vi.hoisted(() => vi.fn());
const ensureSameOriginRequestFromServerContext = vi.hoisted(() => vi.fn());
const getRequest = vi.hoisted(() => vi.fn());
const prisma = vi.hoisted(() => ({
  user: {
    update: vi.fn(),
  },
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn,
  createServerOnlyFn: (handler: () => unknown) => handler,
}));

vi.mock("@tanstack/react-start/server", () => ({
  getRequest,
}));

vi.mock("@/auth/functions.server", () => ({
  ensureAuthenticated,
}));

vi.mock("@/auth/logto.server", () => ({
  fetchLogtoAccountApi,
  getLogtoAccountSecurityUrl,
}));

vi.mock("@/security/same-origin.server", () => ({
  ensureSameOriginRequestFromServerContext,
}));

vi.mock("@/users/functions.server", () => ({
  ensureUser,
}));

vi.mock("@/prisma.server", () => ({
  prisma,
}));

import {
  getAuthenticatedUserProfile,
  getAuthenticatedUserSettings,
  getUserPreferences,
  getUserSecurityUrl,
  updateAuthenticatedUserSettings,
} from "./user-profile";

function jsonResponse(body: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(body), {
    status: init?.status ?? 200,
    headers: {
      "content-type": "application/json",
      ...init?.headers,
    },
  });
}

describe("user profile server functions", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  beforeEach(() => {
    vi.stubEnv("ENABLED_UI_LANGUAGES", undefined);
    vi.clearAllMocks();
    ensureAuthenticated.mockResolvedValue({
      claims: {
        name: "Claims User",
        email: "claims@example.test",
        picture: "https://example.test/claims.png",
      },
      isAuthenticated: true,
    });
    ensureUser.mockResolvedValue({
      id: "user-1",
      locale: "de-CH",
    });
    getRequest.mockReturnValue(
      new Request("https://app.example.test/user-settings", {
        headers: {
          "accept-language": "fr-CA,fr;q=0.9,en;q=0.8",
        },
      }),
    );
    prisma.user.update.mockResolvedValue({
      id: "user-1",
      locale: "fr-FR",
    });
    getLogtoAccountSecurityUrl.mockReturnValue(
      "https://tenant.logto.app/account/security",
    );
    fetchLogtoAccountApi.mockResolvedValue(
      jsonResponse({
        name: "Ada Lovelace",
        avatar: "https://example.test/ada.png",
        primaryEmail: "ada@example.test",
      }),
    );
  });

  it("loads user settings from Logto Account API", async () => {
    ensureUser.mockResolvedValueOnce({
      id: "user-1",
      locale: "de-ch",
      language: "de",
    });

    const result = await getAuthenticatedUserSettings();

    expect(ensureUser).toHaveBeenCalledTimes(1);
    expect(fetchLogtoAccountApi).toHaveBeenCalledWith("/api/my-account");
    expect(result).toEqual({
      profileAvailable: true,
      name: "Ada Lovelace",
      avatarUrl: "https://example.test/ada.png",
      initials: "AL",
      locale: "de-CH",
      language: "de",
      enabledLanguages: ["en"],
    });
  });

  it("resolves the locale from Accept-Language when the user has no stored locale", async () => {
    ensureUser.mockResolvedValueOnce({
      id: "user-1",
      locale: null,
    });

    await expect(getAuthenticatedUserSettings()).resolves.toMatchObject({
      locale: "fr-CA",
    });
  });

  it("falls back to en-US for unsupported or missing browser locales", async () => {
    ensureUser.mockResolvedValueOnce({
      id: "user-1",
      locale: null,
    });
    getRequest.mockReturnValueOnce(
      new Request("https://app.example.test/user-settings", {
        headers: {
          "accept-language": "pt-BR,ko-KR;q=0.9",
        },
      }),
    );

    await expect(getAuthenticatedUserSettings()).resolves.toMatchObject({
      locale: "en-US",
    });

    ensureUser.mockResolvedValueOnce({
      id: "user-1",
      locale: null,
    });
    getRequest.mockReturnValueOnce(
      new Request("https://app.example.test/user-settings"),
    );

    await expect(getAuthenticatedUserSettings()).resolves.toMatchObject({
      locale: "en-US",
    });
  });

  it("returns the Logto account security URL", async () => {
    await expect(getUserSecurityUrl()).resolves.toBe(
      "https://tenant.logto.app/account/security",
    );
  });

  it("omits the account security URL when Logto configuration is unavailable", async () => {
    getLogtoAccountSecurityUrl.mockImplementationOnce(() => {
      throw new Error("LOGTO_ENDPOINT must be set");
    });

    await expect(getUserSecurityUrl()).resolves.toBeNull();
  });

  it("updates user settings through Logto Account API", async () => {
    await updateAuthenticatedUserSettings({
      data: {
        name: "  Ada Lovelace  ",
        avatarUrl: "  https://example.test/ada.png  ",
        locale: "fr-fr",
      },
    });

    expect(ensureSameOriginRequestFromServerContext).toHaveBeenCalledTimes(1);
    expect(fetchLogtoAccountApi).toHaveBeenCalledWith("/api/my-account", {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        name: "Ada Lovelace",
        avatar: "https://example.test/ada.png",
      }),
    });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { locale: "fr-FR" },
      select: { language: true, locale: true },
    });
  });

  it.each(["de", "en", null])(
    "saves only language %s without overwriting browser formatting or identity",
    async (language) => {
      vi.stubEnv("ENABLED_UI_LANGUAGES", "en,de");
      ensureUser.mockResolvedValueOnce({ id: "user-1", locale: null });
      await updateAuthenticatedUserSettings({ data: { language } });
      expect(ensureSameOriginRequestFromServerContext).toHaveBeenCalledOnce();
      expect(fetchLogtoAccountApi).not.toHaveBeenCalled();
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: "user-1" },
        data: { language },
        select: { language: true, locale: true },
      });
    },
  );

  it("uses browser priority for automatic language independently of the regional format", async () => {
    vi.stubEnv("ENABLED_UI_LANGUAGES", "en,de");
    getRequest.mockReturnValue(
      new Request("https://app.example.test", {
        headers: { "accept-language": "fr-CH, de;q=0.8" },
      }),
    );
    ensureUser.mockResolvedValue({
      id: "user-1",
      language: "en",
      locale: null,
    });
    expect(await getUserPreferences()).toEqual({
      locale: "fr-CH",
      language: "en",
      enabledLanguages: ["en", "de"],
    });
    prisma.user.update.mockResolvedValueOnce({ language: null, locale: null });
    expect(
      await updateAuthenticatedUserSettings({ data: { language: null } }),
    ).toMatchObject({ displayLanguage: "de" });
    expect(fetchLogtoAccountApi).not.toHaveBeenCalled();
  });

  it("can change the regional format without contacting the identity provider or overwriting language", async () => {
    vi.stubEnv("ENABLED_UI_LANGUAGES", "en,de");
    // The language changed in another tab between the user lookup and the write.
    ensureUser.mockResolvedValueOnce({
      id: "user-1",
      language: "en",
      locale: null,
    });
    prisma.user.update.mockResolvedValueOnce({
      language: "de",
      locale: "de-AT",
    });
    expect(
      await updateAuthenticatedUserSettings({ data: { locale: "de-at" } }),
    ).toMatchObject({ language: "de", displayLanguage: "de" });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { locale: "de-AT" },
      select: { language: true, locale: true },
    });
    expect(fetchLogtoAccountApi).not.toHaveBeenCalled();
  });

  it("saves language and format together without clearing identity fields", async () => {
    vi.stubEnv("ENABLED_UI_LANGUAGES", "en,de");
    await updateAuthenticatedUserSettings({
      data: { language: "de", locale: "en-ch" },
    });
    expect(fetchLogtoAccountApi).not.toHaveBeenCalled();
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { language: "de", locale: "en-CH" },
      select: { language: true, locale: true },
    });
  });

  it.each(["de", "fr", "de-CH", "", false])(
    "rejects unavailable or malformed language %s before any write",
    async (language) => {
      await expect(
        updateAuthenticatedUserSettings({
          data: { language, locale: "en-US", name: "Ada" },
        }),
      ).rejects.toThrow("Language");
      expect(fetchLogtoAccountApi).not.toHaveBeenCalled();
      expect(prisma.user.update).not.toHaveBeenCalled();
    },
  );

  it("accepts an enabled language together with unrelated profile changes", async () => {
    vi.stubEnv("ENABLED_UI_LANGUAGES", "en,de");
    prisma.user.update.mockResolvedValueOnce({
      language: "de",
      locale: "en-CH",
    });
    await expect(
      updateAuthenticatedUserSettings({
        data: { name: "Ada", locale: "en-CH", language: "de" },
      }),
    ).resolves.toMatchObject({
      language: "de",
      locale: "en-CH",
      enabledLanguages: ["en", "de"],
    });
    expect(fetchLogtoAccountApi).toHaveBeenCalledWith(
      "/api/my-account",
      expect.objectContaining({ body: JSON.stringify({ name: "Ada" }) }),
    );
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { locale: "en-CH", language: "de" },
      select: { language: true, locale: true },
    });
  });

  it("uses Logto error messages for failed updates", async () => {
    fetchLogtoAccountApi.mockResolvedValueOnce(
      jsonResponse({ message: "Avatar is not allowed." }, { status: 400 }),
    );

    await expect(
      updateAuthenticatedUserSettings({
        data: {
          name: "Ada",
          avatarUrl: "https://example.test/ada.png",
          locale: "en-CH",
        },
      }),
    ).rejects.toThrow("Avatar is not allowed.");
  });

  it("keeps local preferences available when Account API access cannot be minted", async () => {
    fetchLogtoAccountApi.mockRejectedValueOnce(
      Object.assign(new Error("Invalid scope."), { code: "invalid_scope" }),
    );

    await expect(getAuthenticatedUserSettings()).resolves.toMatchObject({
      profileAvailable: false,
      locale: "de-CH",
    });
  });

  it("asks users to sign in again when Account API update access cannot be minted", async () => {
    fetchLogtoAccountApi.mockRejectedValueOnce(
      Object.assign(new Error("Not authenticated."), {
        code: "not_authenticated",
      }),
    );

    await expect(
      updateAuthenticatedUserSettings({
        data: {
          name: "Ada",
          avatarUrl: "https://example.test/ada.png",
          locale: "en-CH",
        },
      }),
    ).rejects.toThrow(
      "User settings need a fresh sign-in. Please sign out and sign in again.",
    );
  });

  it("does not expose provider diagnostics in the settings response", async () => {
    fetchLogtoAccountApi.mockRejectedValueOnce(
      new Error("LOGTO_ENDPOINT must be set"),
    );

    await expect(getAuthenticatedUserSettings()).resolves.toMatchObject({
      profileAvailable: false,
      name: "",
      avatarUrl: "",
      enabledLanguages: ["en"],
    });
  });

  it("preserves non-auth Account API update errors", async () => {
    fetchLogtoAccountApi.mockRejectedValueOnce(new Error("fetch failed"));

    await expect(
      updateAuthenticatedUserSettings({
        data: {
          name: "Ada",
          avatarUrl: "https://example.test/ada.png",
          locale: "en-CH",
        },
      }),
    ).rejects.toThrow("fetch failed");
  });

  it("loads shell profile from Logto Account API", async () => {
    await expect(getAuthenticatedUserProfile()).resolves.toEqual({
      displayName: "Ada Lovelace",
      avatarUrl: "https://example.test/ada.png",
      initials: "AL",
    });
    expect(fetchLogtoAccountApi).toHaveBeenCalledWith("/api/my-account");
  });

  it("falls back to claims when Logto Account API rejects shell profile loading", async () => {
    fetchLogtoAccountApi.mockResolvedValueOnce(
      jsonResponse({ message: "Account API is disabled." }, { status: 403 }),
    );

    await expect(getAuthenticatedUserProfile()).resolves.toEqual({
      displayName: "Claims User",
      avatarUrl: "https://example.test/claims.png",
      initials: "CU",
    });
    expect(fetchLogtoAccountApi).toHaveBeenCalledWith("/api/my-account");
  });

  it("falls back to claims when Logto Account API throws during shell profile loading", async () => {
    fetchLogtoAccountApi.mockRejectedValueOnce(
      new Error("Network unavailable"),
    );

    await expect(getAuthenticatedUserProfile()).resolves.toEqual({
      displayName: "Claims User",
      avatarUrl: "https://example.test/claims.png",
      initials: "CU",
    });
    expect(fetchLogtoAccountApi).toHaveBeenCalledWith("/api/my-account");
  });
});
