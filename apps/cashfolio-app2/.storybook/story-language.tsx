import {
  displayLanguages,
  languageNames,
} from "../src/shared/users/display-language";
import { LocalizedControls } from "../src/components/controls/localized-controls";
import { useMemo, type ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { createAppI18n, type DisplayLanguage } from "../src/i18n";

export const languageControl = {
  description: "Display Language",
  toolbar: {
    title: "Language",
    dynamicTitle: true,
    items: displayLanguages.map((value) => ({
      value,
      title: languageNames[value],
    })),
  },
};

export function StoryLanguage({
  language,
  children,
}: {
  language: DisplayLanguage;
  children: ReactNode;
}) {
  const i18n = useMemo(() => createAppI18n(language), [language]);
  return (
    <I18nextProvider i18n={i18n}>
      <LocalizedControls>{children}</LocalizedControls>
    </I18nextProvider>
  );
}
