import { isDisplayLanguage } from "../users/display-language";
import type { DisplayLanguage } from "@/i18n";

const issueCodes = [
  "assetClassMissing",
  "assetClassParentMissing",
  "assetClassCycle",
  "assetClassNameRequired",
  "assetClassNameTooLong",
  "assetClassNoDefault",
  "assetClassHasChildren",
  "assetClassReplacement",
  "assetClassStale",
  "assetClassDeleteStale",
] as const;
export type ClassIssueCode = (typeof issueCodes)[number];

export function classIssue(code: ClassIssueCode) {
  return { code };
}

export function classIssueCode(error: unknown) {
  if (typeof error !== "object" || !error || !("code" in error)) return;
  return issueCodes.find((code) => code === error.code);
}

export type ClassNameConflict = {
  code: "assetClassNameConflict";
  name: string;
  language: DisplayLanguage;
  defaultId?: string;
};

export function isClassNameConflict(
  value: unknown,
): value is ClassNameConflict {
  return (
    typeof value === "object" &&
    value !== null &&
    "code" in value &&
    value.code === "assetClassNameConflict" &&
    "name" in value &&
    typeof value.name === "string" &&
    "language" in value &&
    isDisplayLanguage(value.language) &&
    (!("defaultId" in value) || typeof value.defaultId === "string")
  );
}
