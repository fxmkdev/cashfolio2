import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { createAppI18n, type DisplayLanguage } from "@/i18n";

export function renderReport(
  element: ReactNode,
  language: DisplayLanguage = "en",
) {
  return renderToStaticMarkup(
    <I18nextProvider i18n={createAppI18n(language)}>{element}</I18nextProvider>,
  );
}
