import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { ensureAuthenticated } from "@/auth/functions.server";
import {
  fetchLogtoAccountApi,
  getLogtoAccountSecurityUrl,
} from "@/auth/logto.server";
import {
  resolveAuthenticatedUserProfile,
  type AuthenticatedUserProfile,
} from "@/auth/user-profile";
import { ensureSameOriginRequestFromServerContext } from "@/security/same-origin.server";
import {
  resolveSupportedUserLocale,
  resolveUserLocaleFromAcceptLanguage,
  type UserLocale,
} from "@/user-locale";
import { ensureUser } from "@/users/functions.server";
import {
  enabledLanguages,
  resolveDisplayLanguage,
} from "@/users/language.server";
import type { DisplayLanguage } from "@/i18n";
import { prisma } from "@/prisma.server";
import { normalizeUserSettingsInput } from "./user-settings-input";

export type AuthenticatedUserSettings = {
  profileAvailable: boolean;
  name: string;
  avatarUrl: string;
  initials: string;
  locale: UserLocale;
  language: string | null;
  enabledLanguages: DisplayLanguage[];
};

type LogtoAccountResponse = {
  username: string | null;
  primaryEmail: string | null;
  email: string | null;
  name: string | null;
  avatar: string | null;
};

const accountApiAccessMessage =
  "User settings need a fresh sign-in. Please sign out and sign in again.";

const accountApiAccessErrorCodes = new Set([
  "consent_required",
  "interaction_required",
  "invalid_grant",
  "invalid_scope",
  "login_required",
  "not_authenticated",
]);

function getNullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function readLogtoAccountResponse(value: unknown): LogtoAccountResponse {
  const data =
    typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : {};

  return {
    username: getNullableString(data.username),
    primaryEmail: getNullableString(data.primaryEmail),
    email: getNullableString(data.email),
    name: getNullableString(data.name),
    avatar: getNullableString(data.avatar),
  };
}

function resolveAuthenticatedUserSettingsLocale(
  locale: string | null | undefined,
): UserLocale {
  if (locale) {
    const supportedLocale = resolveSupportedUserLocale(locale);
    if (supportedLocale) {
      return supportedLocale;
    }
  }

  return resolveUserLocaleFromAcceptLanguage(
    getRequest().headers.get("accept-language"),
  );
}

export const resolveAuthenticatedUserLocaleForRequest = createServerOnlyFn(
  async (): Promise<UserLocale> => {
    const user = await ensureUser();
    return resolveAuthenticatedUserSettingsLocale(user.locale);
  },
);

async function readJsonResponse(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function readLogtoErrorMessage(value: unknown): string | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const data = value as Record<string, unknown>;
  return (
    getNullableString(data.message) ??
    getNullableString(data.errorDescription) ??
    getNullableString(data.error_description) ??
    getNullableString(data.error)
  );
}

async function assertLogtoAccountApiOk(
  response: Response,
  fallbackMessage: string,
) {
  if (response.ok) {
    return;
  }

  const message =
    readLogtoErrorMessage(await readJsonResponse(response)) ?? fallbackMessage;
  throw new Error(message);
}

async function fetchAuthenticatedLogtoAccount(): Promise<LogtoAccountResponse> {
  const response = await fetchLogtoAccountApiSafely("/api/my-account");
  await assertLogtoAccountApiOk(response, "Failed to load user settings.");
  return readLogtoAccountResponse(await readJsonResponse(response));
}

async function fetchLogtoAccountApiSafely(
  pathname: string,
  init?: RequestInit,
) {
  try {
    return init
      ? await fetchLogtoAccountApi(pathname, init)
      : await fetchLogtoAccountApi(pathname);
  } catch (error) {
    if (isLogtoAccountApiAccessError(error)) {
      throw new Error(accountApiAccessMessage, { cause: error });
    }
    throw error;
  }
}

function isLogtoAccountApiAccessError(error: unknown) {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  const data = error as Record<string, unknown>;
  return (
    typeof data.code === "string" && accountApiAccessErrorCodes.has(data.code)
  );
}

function resolveSettingsProfileFromLogtoAccount(
  account: LogtoAccountResponse,
): AuthenticatedUserProfile {
  return resolveAuthenticatedUserProfile({
    name: account.name ?? account.username ?? account.primaryEmail,
    email: account.email ?? account.primaryEmail,
    picture: account.avatar,
  });
}

export const getAuthenticatedUserProfile = createServerFn({
  method: "GET",
}).handler(async (): Promise<AuthenticatedUserProfile> => {
  const context = await ensureAuthenticated();
  try {
    return resolveSettingsProfileFromLogtoAccount(
      await fetchAuthenticatedLogtoAccount(),
    );
  } catch {
    return resolveAuthenticatedUserProfile(context.claims);
  }
});

export const getAuthenticatedUserLocale = createServerFn({
  method: "GET",
}).handler(resolveAuthenticatedUserLocaleForRequest);

export const getUserSecurityUrl = createServerFn({
  method: "GET",
}).handler(() => {
  try {
    return getLogtoAccountSecurityUrl();
  } catch {
    return null;
  }
});

async function loadUserPreferences() {
  const user = await ensureUser();
  return {
    locale: resolveAuthenticatedUserSettingsLocale(user.locale),
    language: user.language,
    enabledLanguages: enabledLanguages(),
  };
}
export const getUserPreferences = createServerFn({ method: "GET" }).handler(
  loadUserPreferences,
);

export const getAuthenticatedUserSettings = createServerFn({
  method: "GET",
}).handler(async (): Promise<AuthenticatedUserSettings> => {
  const preferences = await loadUserPreferences();
  // The profile provider can be unavailable even for an authenticated user.
  const account = await fetchAuthenticatedLogtoAccount().catch(() => null);
  return {
    ...preferences,
    profileAvailable: account !== null,
    name: account?.name ?? "",
    avatarUrl: account?.avatar ?? "",
    initials: account
      ? resolveSettingsProfileFromLogtoAccount(account).initials
      : "",
  };
});

export const updateAuthenticatedUserSettings = createServerFn({
  method: "POST",
})
  .validator(normalizeUserSettingsInput)
  .handler(async ({ data }) => {
    ensureSameOriginRequestFromServerContext();
    const languages = enabledLanguages();
    if (data.language != null && !languages.includes(data.language)) {
      throw new Error("Language must be an enabled option.");
    }
    const user = await ensureUser();
    const displayLanguage = resolveDisplayLanguage(
      data.language === undefined ? user.language : data.language,
      getRequest().headers.get("accept-language"),
      languages,
    );
    if (!("name" in data)) {
      const updated = await prisma.user.update({
        where: { id: user.id },
        data,
        select: { language: true },
      });
      return { ...updated, displayLanguage };
    }

    const response = await fetchLogtoAccountApiSafely("/api/my-account", {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        name: data.name,
        avatar: data.avatarUrl,
      }),
    });
    await assertLogtoAccountApiOk(response, "Failed to save user settings.");

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(data.locale !== undefined && { locale: data.locale }),
        ...(data.language !== undefined && { language: data.language }),
      },
      select: { language: true },
    });

    const account = readLogtoAccountResponse(await readJsonResponse(response));
    const profile = resolveSettingsProfileFromLogtoAccount(account);

    return {
      name: account.name ?? "",
      avatarUrl: account.avatar ?? "",
      initials: profile.initials,
      locale:
        data.locale ?? resolveAuthenticatedUserSettingsLocale(user.locale),
      language: updated.language,
      displayLanguage,
      enabledLanguages: languages,
    };
  });
