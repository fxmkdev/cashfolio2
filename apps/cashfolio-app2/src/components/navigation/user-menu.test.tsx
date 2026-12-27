import {
  Children,
  isValidElement,
  type ComponentType,
  type ReactNode,
} from "react";
import { describe, expect, it, vi } from "vitest";

const useRouteContext = vi.hoisted(() => vi.fn(() => ({})));

vi.mock("react-i18next", async () => {
  const { createAppI18n } = await import("@/i18n");
  const i18n = createAppI18n("en");
  return {
    useTranslation: (ns: string) => ({ t: i18n.getFixedT(null, ns), i18n }),
  };
});

vi.mock("@tanstack/react-router", async () => {
  const React = await vi.importActual<typeof import("react")>("react");

  return {
    useRouteContext,
    createLink: (Component: ComponentType<Record<string, unknown>>) =>
      React.forwardRef<
        HTMLAnchorElement,
        {
          search?: Record<string, unknown>;
          to?: string;
          [key: string]: unknown;
        }
      >(function LinkMenuItem({ search, to, ...props }, ref) {
        const searchParams = new URLSearchParams();
        for (const [key, value] of Object.entries(search ?? {})) {
          if (typeof value === "string") {
            searchParams.set(key, value);
          }
        }
        const suffix = searchParams.size ? `?${searchParams.toString()}` : "";
        const href = `${to ?? "#"}${suffix}`;
        return React.createElement(Component, { ...props, href, ref });
      }),
  };
});

import { UserMenuItems } from "./user-menu";

describe("UserMenuItems", () => {
  it("renders user settings, account security, and sign out entries", () => {
    const menuItems = UserMenuItems({
      userSecurityUrl: "https://tenant.logto.app/account/security",
      userSettingsReturnTo: "/book-1/accounts?tab=ASSET&mode=active",
    });
    if (!isValidElement<{ children: ReactNode }>(menuItems)) {
      throw new Error("Expected UserMenuItems to return a React element.");
    }

    const children = Children.toArray(menuItems.props.children);
    const [settingsItem, securityItem, , signOutForm] = children;

    expect(settingsItem).toMatchObject({
      props: {
        children: "User Settings",
        preload: false,
        search: { returnTo: "/book-1/accounts?tab=ASSET&mode=active" },
        to: "/user-settings",
      },
    });
    expect(securityItem).toMatchObject({
      props: {
        children: "Sign-In & Security",
        href: "https://tenant.logto.app/account/security?ui_locales=en",
        rel: "noopener noreferrer",
        target: "_blank",
      },
    });
    expect(signOutForm).toMatchObject({
      props: {
        action: "/api/logto/sign-out",
        method: "post",
      },
    });
    if (!isValidElement<{ children: ReactNode }>(signOutForm)) {
      throw new Error("Expected sign out form to be a React element.");
    }

    expect(signOutForm.props.children).toMatchObject({
      props: {
        children: "Sign Out",
        type: "submit",
      },
    });
  });

  it.each(["de", "es"])(
    "uses %s for Account Center even in English Admin",
    (language) => {
      useRouteContext.mockReturnValueOnce({ i18n: { language } });
      const menuItems = UserMenuItems({
        userSecurityUrl: "https://tenant.logto.app/account/security",
        userSettingsReturnTo: "/admin",
      });
      const [, securityItem] = Children.toArray(menuItems.props.children);
      expect(securityItem).toMatchObject({
        props: {
          children: "Sign-In & Security",
          href: `https://tenant.logto.app/account/security?ui_locales=${language}+en`,
        },
      });
    },
  );

  it("omits account security when no URL is available", () => {
    const menuItems = UserMenuItems({
      userSecurityUrl: null,
      userSettingsReturnTo: "/admin",
    });
    if (!isValidElement<{ children: ReactNode }>(menuItems)) {
      throw new Error("Expected UserMenuItems to return a React element.");
    }

    expect(Children.toArray(menuItems.props.children)).not.toContainEqual(
      expect.objectContaining({
        props: expect.objectContaining({
          children: "Sign-In & Security",
        }),
      }),
    );
  });
});
