import type { DisplayLanguage } from "@/i18n";
import { RESOURCE_LIMITS } from "./resources/resource-limits";
import { displayLanguages, isDisplayLanguage } from "./users/display-language";

export type NameTranslations = Partial<Record<DisplayLanguage, string>>;
export type Named = { name: string; nameTranslations?: NameTranslations };

export function readNameTranslations(value: unknown): NameTranslations {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid name translations.");
  const translations: NameTranslations = {};
  for (const [language, name] of Object.entries(value)) {
    if (!isDisplayLanguage(language) || typeof name !== "string")
      throw new Error("Invalid name translation.");
    const trimmed = name.trim();
    if (trimmed.length > RESOURCE_LIMITS.name)
      throw new Error("Name cannot exceed 255 characters.");
    if (trimmed) translations[language] = trimmed;
  }
  return translations;
}

export function withNameTranslations<T extends { nameTranslations?: unknown }>(
  row: T,
) {
  const { nameTranslations, ...rest } = row;
  return { ...rest, nameTranslations: readNameTranslations(nameTranslations) };
}

export function displayName(item: Named, language: string) {
  return (
    (isDisplayLanguage(language) &&
      item.nameTranslations?.[language]?.trim()) ||
    item.name
  );
}

export function nameAliases(item: Named) {
  return [
    ...new Set([item.name, ...Object.values(item.nameTranslations ?? {})]),
  ];
}

export function nameConflictField(candidate: Named, sibling: Named | string) {
  const other = typeof sibling === "string" ? { name: sibling } : sibling;
  const equal = (a: string, b: string) =>
    a.localeCompare(b, undefined, { sensitivity: "accent" }) === 0;
  if (equal(candidate.name, other.name)) return "name";
  for (const language of displayLanguages) {
    if (
      (candidate.nameTranslations?.[language] ||
        other.nameTranslations?.[language]) &&
      equal(displayName(candidate, language), displayName(other, language))
    ) {
      return candidate.nameTranslations?.[language]?.trim() ? language : "name";
    }
  }
}

export function namesConflict(candidate: Named, sibling: Named | string) {
  return nameConflictField(candidate, sibling) !== undefined;
}
