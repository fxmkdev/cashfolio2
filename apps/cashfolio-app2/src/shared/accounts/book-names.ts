import { displayName, nameAliases, type Named } from "../name-translations";
import type { DisplayLanguage } from "@/i18n";

type Entry = Named & { id: string };
export type BookNamesData = {
  languages: DisplayLanguage[];
  hierarchyOrder?: Record<string, number>;
  accounts: (Entry & { groupId: string | null })[];
  groups: (Entry & { parentGroupId: string | null; isActive?: boolean })[];
};

export function bookNames(data: BookNamesData, language: string) {
  const accounts = new Map(data.accounts.map((item) => [item.id, item]));
  const groups = new Map(data.groups.map((item) => [item.id, item]));
  function account(id: string, fallback: string) {
    const item = accounts.get(id);
    return item ? displayName(item, language) : fallback;
  }
  function group(id: string, fallback: string) {
    const item = groups.get(id);
    return item ? displayName(item, language) : fallback;
  }
  function ancestors(groupId?: string | null) {
    const path: Entry[] = [];
    const seen = new Set<string>();
    let item = groupId ? groups.get(groupId) : undefined;
    while (item && !seen.has(item.id)) {
      seen.add(item.id);
      path.unshift(item);
      item = item.parentGroupId ? groups.get(item.parentGroupId) : undefined;
    }
    return path;
  }
  function accountPath(id: string) {
    return ancestors(accounts.get(id)?.groupId);
  }
  function pathLabels(path: Entry[]) {
    return path.map((item) => displayName(item, language));
  }
  function aliases(path: Entry[]) {
    return path.flatMap(nameAliases);
  }
  function accountLabel<T extends { id: string; name: string }>(item: T): T {
    const name = account(item.id, item.name);
    return name === item.name ? item : { ...item, name };
  }
  function accountWithPath<
    T extends { id: string; name: string; groupPathSegments: string[] },
  >(item: T): T {
    if (!accounts.has(item.id)) return item;
    return {
      ...accountLabel(item),
      groupPathSegments: pathLabels(accountPath(item.id)),
    };
  }
  return {
    accountLabel,
    accountWithPath,
    language,
    languages: data.languages,
    hierarchyOrder: data.hierarchyOrder,
    accounts,
    groups,
    account,
    group,
    accountPath,
    ancestors,
    pathLabels,
    aliases,
  };
}
export type BookNames = ReturnType<typeof bookNames>;
