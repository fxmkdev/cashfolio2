import { isDisplayLanguage } from "@/shared/users/display-language";
import type { DisplayLanguage } from "@/i18n";
import { resolveSupportedUserLocale, type UserLocale } from "@/user-locale";
import { assertRecord } from "./input-validation";

type NormalizedUserSettingsInput =
  | { language?: DisplayLanguage | null; locale?: UserLocale }
  | {
      name: string | null | undefined;
      avatarUrl: string | null | undefined;
      locale?: UserLocale;
      language?: DisplayLanguage | null;
    };

const fieldLabels = {
  avatarUrl: "Avatar URL",
  locale: "Regional format",
  name: "Name",
} as const;

function readOptionalTextField(
  data: Record<string, unknown>,
  field: "avatarUrl" | "name",
): string | null | undefined {
  const value = data[field];
  // Omit missing fields from the Logto PATCH. Only an explicit clear sends null.
  if (value == null) {
    return value;
  }
  if (typeof value !== "string") {
    throw new Error(`${fieldLabels[field]} must be a string.`);
  }

  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

function readLocaleField(data: Record<string, unknown>): UserLocale {
  const value = data.locale;
  if (typeof value !== "string") {
    throw new Error(`${fieldLabels.locale} must be a string.`);
  }

  const normalized = value.trim();
  const locale = resolveSupportedUserLocale(normalized);
  if (!locale) {
    throw new Error(`${fieldLabels.locale} must be a supported option.`);
  }

  return locale;
}

export function normalizeUserSettingsInput(
  value: unknown,
): NormalizedUserSettingsInput {
  assertRecord(value);
  const language = value.language;
  if (
    language !== undefined &&
    language !== null &&
    !isDisplayLanguage(language)
  ) {
    throw new Error("Language must be a supported option.");
  }
  const preferences: NormalizedUserSettingsInput = {
    ...(language !== undefined && { language }),
    ...(value.locale !== undefined && { locale: readLocaleField(value) }),
  };
  if (value.name === undefined && value.avatarUrl === undefined) {
    if (language === undefined && value.locale === undefined)
      throw new Error("No settings provided.");
    return preferences;
  }

  const name = readOptionalTextField(value, "name");
  if (name && name.length > 128) {
    throw new Error("Name cannot be longer than 128 characters.");
  }

  const avatarUrl = readOptionalTextField(value, "avatarUrl");
  if (avatarUrl && avatarUrl.length > 2048) {
    throw new Error("Avatar URL cannot be longer than 2048 characters.");
  }
  if (avatarUrl) {
    let url: URL;
    try {
      url = new URL(avatarUrl);
    } catch {
      throw new Error("Avatar URL must be a valid absolute URL.");
    }

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("Avatar URL must use HTTP or HTTPS.");
    }
  }

  return { name, avatarUrl, ...preferences };
}
