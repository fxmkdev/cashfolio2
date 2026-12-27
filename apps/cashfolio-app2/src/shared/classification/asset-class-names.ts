import type { TFunction } from "i18next";
import { createAppI18n, type DisplayLanguage } from "@/i18n";
import {
  assetClassLabels,
  type ClassificationNode,
  type defaultAssetClassIds,
} from "./asset-class";

export function translatedDefaults(
  t: TFunction<string>,
): ReadonlyMap<string, string> {
  const labels = {
    CASH_AND_CASH_EQUIVALENTS: t(
      "assetClasses:defaults.CASH_AND_CASH_EQUIVALENTS",
    ),
    EQUITIES: t("assetClasses:defaults.EQUITIES"),
    FIXED_INCOME: t("assetClasses:defaults.FIXED_INCOME"),
    REAL_ESTATE: t("assetClasses:defaults.REAL_ESTATE"),
    COMMODITIES_AND_PRECIOUS_METALS: t(
      "assetClasses:defaults.COMMODITIES_AND_PRECIOUS_METALS",
    ),
    DIGITAL_ASSETS: t("assetClasses:defaults.DIGITAL_ASSETS"),
    ALTERNATIVE_INVESTMENTS: t("assetClasses:defaults.ALTERNATIVE_INVESTMENTS"),
    MULTI_ASSET_INVESTMENTS: t("assetClasses:defaults.MULTI_ASSET_INVESTMENTS"),
    OTHER_ASSETS: t("assetClasses:defaults.OTHER_ASSETS"),
    BANK_DEPOSITS: t("assetClasses:defaults.BANK_DEPOSITS"),
    PHYSICAL_CASH: t("assetClasses:defaults.PHYSICAL_CASH"),
    MONEY_MARKET_INVESTMENTS: t(
      "assetClasses:defaults.MONEY_MARKET_INVESTMENTS",
    ),
    LISTED_EQUITIES: t("assetClasses:defaults.LISTED_EQUITIES"),
    PRIVATE_EQUITY: t("assetClasses:defaults.PRIVATE_EQUITY"),
    GOVERNMENT_BONDS: t("assetClasses:defaults.GOVERNMENT_BONDS"),
    CORPORATE_BONDS: t("assetClasses:defaults.CORPORATE_BONDS"),
    DIRECT_PROPERTY: t("assetClasses:defaults.DIRECT_PROPERTY"),
    REAL_ESTATE_FUNDS: t("assetClasses:defaults.REAL_ESTATE_FUNDS"),
    PRECIOUS_METALS: t("assetClasses:defaults.PRECIOUS_METALS"),
    OTHER_COMMODITIES: t("assetClasses:defaults.OTHER_COMMODITIES"),
    CRYPTOCURRENCIES: t("assetClasses:defaults.CRYPTOCURRENCIES"),
    OTHER_DIGITAL_ASSETS: t("assetClasses:defaults.OTHER_DIGITAL_ASSETS"),
    HEDGE_FUNDS: t("assetClasses:defaults.HEDGE_FUNDS"),
    STRUCTURED_PRODUCTS: t("assetClasses:defaults.STRUCTURED_PRODUCTS"),
  } satisfies Record<keyof typeof defaultAssetClassIds, string>;
  return new Map(Object.entries(labels));
}

// Validation needs all enabled languages, independent of the current viewer.
// Retain only immutable strings, never a request's translation instance.
const catalogs = new Map<DisplayLanguage, ReadonlyMap<string, string>>();
export function defaultsForLanguage(language: DisplayLanguage) {
  let labels = catalogs.get(language);
  if (!labels) {
    labels = translatedDefaults(
      createAppI18n(language).getFixedT(null, "assetClasses"),
    );
    catalogs.set(language, labels);
  }
  return labels;
}

export function nameKey(name: string) {
  return name.normalize("NFC").toLowerCase();
}

export function classNameFor(
  node: { id?: string; name: string; usesDefaultName?: boolean },
  defaults: ReadonlyMap<string, string>,
) {
  return node.usesDefaultName && node.id
    ? (defaults.get(node.id) ?? node.name)
    : node.name;
}

/** Resolve against the complete sibling set before filtering picker options. */
export function assetClassDisplayNames(
  nodes: readonly ClassificationNode[],
  defaults: ReadonlyMap<string, string>,
) {
  const names = new Map<string, string>();
  const siblings = new Map<string | null, Set<string>>();
  const duplicates = new Set<ClassificationNode>();
  // Reserve custom names first. Stable IDs break ties between defaults.
  const ordered = nodes.toSorted(
    (a, b) =>
      Number(a.usesDefaultName) - Number(b.usesDefaultName) ||
      a.id.localeCompare(b.id, "en"),
  );
  for (const node of ordered) {
    const taken = siblings.get(node.parentId) ?? new Set<string>();
    siblings.set(node.parentId, taken);
    const label = classNameFor(node, defaults);
    if (node.usesDefaultName && taken.has(nameKey(label))) duplicates.add(node);
    taken.add(nameKey(label));
    names.set(node.id, label);
  }
  for (const node of duplicates) {
    const taken = siblings.get(node.parentId)!;
    const base = `${names.get(node.id)} (${assetClassLabels[node.id] ?? node.name})`;
    let label = base;
    for (let n = 2; taken.has(nameKey(label)); n++) label = `${base} ${n}`;
    taken.add(nameKey(label));
    names.set(node.id, label);
  }
  return names;
}
