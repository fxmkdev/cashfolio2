import { LocalizedControls } from "@/components/controls/localized-controls";
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  Scripts,
  useRouterState,
} from "@tanstack/react-router";
import {
  ColorSchemeScript,
  MantineProvider,
  mantineHtmlProps,
  useComputedColorScheme,
} from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import { NavigationLoadingBar } from "../components/navigation/navigation-loading-bar";
import { GlobalLoadingProvider } from "../components/navigation/global-loading";
import { createDocumentTitleHead } from "@/shared/navigation/document-title";
import "../mantine";
import { theme } from "../theme";
import type { i18n } from "i18next";
import { useEffect, useMemo } from "react";
import { I18nextProvider, useTranslation } from "react-i18next";
import { createAppI18n } from "@/i18n";
import { NotFoundPage } from "./-not-found-page";

export const Route = createRootRouteWithContext<{
  i18n: i18n;
  initializeLanguage: () => Promise<void> | undefined;
}>()({
  beforeLoad: ({ context }) => context.initializeLanguage(),
  head: () => createDocumentTitleHead(),
  component: RootComponent,
  notFoundComponent: NotFoundPage,
});

function RootComponent() {
  const { i18n: customerI18n } = Route.useRouteContext();
  const admin = useRouterState({
    // The root Outlet can render its 404 while Admin still matches a URL prefix.
    select: ({ matches }) =>
      !matches[0]?._notFound &&
      matches.some((match) => match.routeId === "/admin"),
  });
  const i18n = useMemo(
    () => (admin ? createAppI18n("en") : customerI18n),
    [admin, customerI18n],
  );
  const { i18n: activeI18n } = useTranslation(undefined, { i18n });
  return (
    <html lang={activeI18n.language} {...mantineHtmlProps}>
      <head>
        <meta charSet="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <link
          rel="icon"
          type="image/png"
          href="/favicon-96x96.png"
          sizes="96x96"
        />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <link rel="shortcut icon" href="/favicon.ico" />
        <link
          rel="apple-touch-icon"
          sizes="180x180"
          href="/apple-touch-icon.png"
        />
        <meta name="apple-mobile-web-app-title" content="Cashfolio" />
        <link rel="manifest" href="/site.webmanifest" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap"
        />
        <ColorSchemeScript defaultColorScheme="auto" />
        <HeadContent />
      </head>
      <body>
        <I18nextProvider i18n={i18n}>
          <MantineProvider theme={theme} defaultColorScheme="auto">
            <LocalizedControls>
              <Notifications />
              <GlobalLoadingProvider>
                <NavigationLoadingBar />
                <AgThemeModeSynchronizer>
                  <Outlet />
                </AgThemeModeSynchronizer>
              </GlobalLoadingProvider>
            </LocalizedControls>
          </MantineProvider>
        </I18nextProvider>
        <Scripts />
      </body>
    </html>
  );
}

function AgThemeModeSynchronizer({ children }: { children: React.ReactNode }) {
  const colorScheme = useComputedColorScheme();

  useEffect(() => {
    document.documentElement.setAttribute("data-ag-theme-mode", colorScheme);
  }, [colorScheme]);

  return children;
}
