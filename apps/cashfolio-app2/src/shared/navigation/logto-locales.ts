export function logtoUiLocales(language: string) {
  return language === "de" || language === "es" ? `${language} en` : "en";
}

export function localizeLogtoAccountUrl(href: string, language: string) {
  const url = new URL(href);
  url.searchParams.set("ui_locales", logtoUiLocales(language));
  return url.toString();
}
