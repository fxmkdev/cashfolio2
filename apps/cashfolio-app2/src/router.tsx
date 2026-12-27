import { createRouter } from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";
import { createAppI18n } from "./i18n";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  // Keep production in English until language selection is enabled.
  const i18n = createAppI18n("en");
  return createRouter({
    context: { i18n },
    // Only the selected language needs to travel with the SSR response.
    dehydrate: () => ({ language: i18n.language }),
    hydrate: async (state) => {
      if (state?.language && state.language !== i18n.language) {
        await i18n.changeLanguage(state.language);
      }
    },
    Wrap: ({ children }) => (
      <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
    ),
    routeTree,
    defaultPreload: "intent",
    notFoundMode: "root",
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
