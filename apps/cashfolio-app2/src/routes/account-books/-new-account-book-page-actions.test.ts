import { MantineProvider, Menu } from "@mantine/core";
import { createElement, forwardRef } from "react";
import { createAppI18n, type DisplayLanguage } from "@/i18n";
import { I18nextProvider } from "react-i18next";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  NewAccountBookPageActions,
  NewAccountBookSignOutMenuItem,
  resolveNewAccountBookReturnTarget,
} from "./-new-account-book-page-actions";

function renderTranslated(
  children: ReactNode,
  language: DisplayLanguage = "en",
) {
  return renderToStaticMarkup(
    createElement(I18nextProvider, { i18n: createAppI18n(language) }, children),
  );
}

vi.mock("@/components/navigation/link-button", () => ({
  LinkButton: forwardRef<HTMLAnchorElement, { to: string }>(
    function MockLinkButton({ to, ...props }, ref) {
      return createElement("a", {
        ...props,
        ref,
        href: to,
        "data-router-link": "true",
      });
    },
  ),
}));

const accountBooks = [
  { id: "storybook-book", name: "Storybook Book" },
  { id: "other-book", name: "Other Book" },
];

const userProfile = {
  displayName: "Storybook User",
  avatarUrl: null,
  initials: "SU",
};

describe("resolveNewAccountBookReturnTarget", () => {
  it("resolves same-app paths for accessible account books", () => {
    expect(
      resolveNewAccountBookReturnTarget({
        accountBooks,
        returnTo: "/storybook-book/dashboard?period=2026-01#rows",
      }),
    ).toEqual({
      accountBookName: "Storybook Book",
      href: "/storybook-book/dashboard?period=2026-01#rows",
    });
  });

  it("ignores unsafe external return targets", () => {
    expect(
      resolveNewAccountBookReturnTarget({
        accountBooks,
        returnTo: "https://evil.example/storybook-book/accounts",
      }),
    ).toBeNull();

    expect(
      resolveNewAccountBookReturnTarget({
        accountBooks,
        returnTo: "//evil.example/storybook-book/accounts",
      }),
    ).toBeNull();
  });

  it("ignores inaccessible account book ids", () => {
    expect(
      resolveNewAccountBookReturnTarget({
        accountBooks,
        returnTo: "/missing-book/accounts",
      }),
    ).toBeNull();
  });
});

describe("NewAccountBookPageActions", () => {
  it("renders a user menu trigger without a return target", () => {
    const markup = renderTranslated(
      createElement(
        MantineProvider,
        null,
        createElement(NewAccountBookPageActions, {
          returnTarget: null,
          userProfile,
        }),
      ),
    );

    expect(markup).toContain("Open user menu, current: Storybook User");
    expect(markup).toContain("SU");
    expect(markup).not.toContain("Back to");
  });

  it("renders the sign-out menu item as a post form", () => {
    const markup = renderTranslated(
      createElement(
        MantineProvider,
        null,
        createElement(
          Menu,
          { opened: true, withinPortal: false },
          createElement(
            Menu.Target,
            null,
            createElement("button", { type: "button" }, "Open"),
          ),
          createElement(
            Menu.Dropdown,
            null,
            createElement(NewAccountBookSignOutMenuItem),
          ),
        ),
      ),
    );

    expect(markup).toContain('action="/api/logto/sign-out"');
    expect(markup).toContain('method="post"');
    expect(markup).toContain('type="submit"');
    expect(markup).toContain("Sign Out");
  });

  it("translates the return link while keeping the book name verbatim", () => {
    const markup = renderTranslated(
      createElement(
        MantineProvider,
        null,
        createElement(NewAccountBookPageActions, {
          returnTarget: { href: "/book/accounts", accountBookName: "My Book" },
          userProfile,
        }),
      ),
      "de",
    );
    expect(markup).toContain("Zurück zu My Book");
  });

  it("renders a back link for a valid return target", () => {
    const markup = renderTranslated(
      createElement(
        MantineProvider,
        null,
        createElement(NewAccountBookPageActions, {
          returnTarget: {
            accountBookName: "Storybook Book",
            href: "/storybook-book/transactions?period=2026-01",
          },
          userProfile,
        }),
      ),
    );

    expect(markup).toContain(
      'href="/storybook-book/transactions?period=2026-01"',
    );
    expect(markup).toContain('data-router-link="true"');
    expect(markup).toContain("Back to Storybook Book");
    expect(markup).not.toContain('action="/api/logto/sign-out"');
  });
});
