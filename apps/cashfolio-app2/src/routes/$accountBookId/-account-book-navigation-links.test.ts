import { MantineProvider } from "@mantine/core";
import { createElement } from "react";
import { createAppI18n, type DisplayLanguage } from "@/i18n";
import { I18nextProvider } from "react-i18next";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

function renderTranslated(
  children: ReactNode,
  language: DisplayLanguage = "en",
) {
  return renderToStaticMarkup(
    createElement(I18nextProvider, { i18n: createAppI18n(language) }, children),
  );
}

vi.mock("@/components/navigation/link-nav-link", () => ({
  LinkNavLink: ({
    label,
    params,
    to,
  }: {
    label: string;
    params?: { accountBookId: string };
    to: string;
  }) =>
    createElement(
      "a",
      {
        href: params ? to.replace("$accountBookId", params.accountBookId) : to,
      },
      label,
    ),
}));

import {
  AccountBookFooterNavigationLinks,
  AccountBookNavigationLinks,
} from "./-account-book-navigation-links";

const commonProps = {
  accountBookId: "book-1",
  activeSection: "accounts" as const,
  accountsLinkSearch: { tab: "BALANCE" as const, mode: "active" as const },
  collapsed: false,
  onNavigate: vi.fn(),
  periodLinkSearch: {},
};

function renderFooterNavigation(canAccessAdmin: boolean) {
  return renderTranslated(
    createElement(
      MantineProvider,
      null,
      createElement(AccountBookFooterNavigationLinks, {
        ...commonProps,
        canAccessAdmin,
      }),
    ),
  );
}

describe("account book navigation", () => {
  it("uses German tool and navigation names without changing destinations", () => {
    const markup = renderTranslated(
      createElement(
        MantineProvider,
        null,
        createElement(AccountBookNavigationLinks, commonProps),
        createElement(AccountBookFooterNavigationLinks, {
          ...commonProps,
          canAccessAdmin: false,
        }),
      ),
      "de",
    );
    expect(markup).toContain('href="/book-1/accounts">Konten');
    expect(markup).toContain('href="/book-1/dashboard">Dashboard');
    expect(markup).toContain('aria-label="Werkzeuge"');
    expect(markup).toContain('href="/book-1/securities">Wertpapiersuche');
  });

  it("groups Categories and Asset Classes between History and Settings and keeps Security Search out of the book links", () => {
    const markup = renderTranslated(
      createElement(
        MantineProvider,
        null,
        createElement(AccountBookNavigationLinks, commonProps),
      ),
    );

    expect(markup).toMatch(
      />Dashboard<.*>Accounts<.*>Transactions<.*>History</,
    );
    expect(markup).toMatch(
      /History.*href="\/book-1\/categories">Categories.*href="\/book-1\/asset-classes">Asset Classes.*href="\/book-1\/settings">Settings/,
    );
    expect(markup).not.toContain("/securities");
  });

  it("shows the root Admin link after Tools for users with Admin access", () => {
    const markup = renderFooterNavigation(true);

    expect(markup).toMatch(/Security Search.*href="\/admin">Admin/);
    expect(markup.match(/>Admin</g)).toHaveLength(1);
  });

  it("keeps Tools available without Admin access", () => {
    const markup = renderFooterNavigation(false);

    expect(markup).toContain("Tools");
    expect(markup).toContain('href="/book-1/securities">Security Search');
    expect(markup).not.toContain("Settings");
    expect(markup).not.toContain('href="/admin"');
  });
});
