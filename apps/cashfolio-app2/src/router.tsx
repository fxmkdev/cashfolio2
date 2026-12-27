import { createRouter } from "@tanstack/react-router";
import { createAppI18n } from "./i18n";
import { routeTree } from "./routeTree.gen";
import { resolveDisplayLanguageForRequest } from "./server/authentication";
import { RouteErrorPage } from "./components/navigation/route-error-page";

export function getRouter() {
  const i18n = createAppI18n("en");
  let initialization: Promise<void> | undefined;
  async function initializeLanguage() {
    const language = await resolveDisplayLanguageForRequest();
    if (language !== i18n.language) await i18n.changeLanguage(language);
  }
  return createRouter({
    context: {
      i18n,
      // Resolve once before child loaders and titles. Client navigation and
      // speculative preloads keep the language restored during hydration.
      initializeLanguage: () => {
        if (import.meta.env.SSR)
          return (initialization ??= initializeLanguage());
      },
    },
    // Only the selected language needs to travel with the SSR response.
    dehydrate: () => ({ language: i18n.language }),
    hydrate: async (state) => {
      if (state?.language && state.language !== i18n.language) {
        await i18n.changeLanguage(state.language);
      }
    },
    routeTree,
    defaultErrorComponent: RouteErrorPage,
    defaultPreload: "intent",
    notFoundMode: "root",
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
