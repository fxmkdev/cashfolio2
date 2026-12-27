import { MantineProvider } from "@mantine/core";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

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
  return renderToStaticMarkup(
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
  it("places Settings after History and keeps Security Search out of the book links", () => {
    const markup = renderToStaticMarkup(
      createElement(
        MantineProvider,
        null,
        createElement(AccountBookNavigationLinks, commonProps),
      ),
    );

    expect(markup).toMatch(/History.*href="\/book-1\/settings">Settings/);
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
