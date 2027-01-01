import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { findVisibleMenuItem } from "@/storybook-test-utils";
import {
  AccountBookShellSmokeHarness,
  readDesktopRailPreference,
  resetDesktopRailPreference,
} from "./-route-shell.story-fixtures";

function getSecuritySearchLink(canvasElement: HTMLElement) {
  const tools = within(canvasElement).getByRole("group", { name: "Tools" });
  return within(tools).getByRole("link", { name: "Security Search" });
}

async function findUserMenuButton(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  return await canvas.findByRole("button", {
    name: /Storybook User/,
  });
}

const meta = {
  title: "Screens/App Shell/Account Book Shell",
  parameters: { layout: "fullscreen", controls: { disable: true } },
  component: AccountBookShellSmokeHarness,
  loaders: [
    () => {
      // Vitest seeds these after each preceding story; the setup hook must clear them.
      if (import.meta.env.MODE === "test") {
        expect(
          window.localStorage.getItem("cashfolio-storybook-isolation"),
        ).toBeNull();
        expect(
          window.sessionStorage.getItem("cashfolio-storybook-isolation"),
        ).toBeNull();
      }
      return {};
    },
  ],
} satisfies Meta<typeof AccountBookShellSmokeHarness>;

export default meta;

type Story = StoryObj<typeof meta>;

export const RouteSmoke: Story = {
  parameters: {
    router: {
      initialPath: "/storybook-book/accounts?tab=ASSET&mode=active",
    },
  },
  loaders: [resetDesktopRailPreference],
  render: () => <AccountBookShellSmokeHarness />,
  play: async ({ canvasElement }) => {
    if (import.meta.env.MODE === "test") {
      await expect(window.innerWidth).toBe(1280);
      await expect(window.innerHeight).toBe(900);
    }
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await expect(canvas.getByTestId("router-path")).toHaveTextContent(
      "/storybook-book/accounts",
    );

    await expect(
      await canvas.findByRole("button", { name: "Collapse Sidebar" }),
    ).toBeVisible();

    await userEvent.click(canvas.getByRole("link", { name: "Transactions" }));
    await waitFor(() => {
      expect(canvas.getByTestId("router-path")).toHaveTextContent(
        "/storybook-book/transactions",
      );
    });

    await userEvent.click(canvas.getByRole("link", { name: "Dashboard" }));
    await waitFor(() => {
      expect(canvas.getByTestId("router-path")).toHaveTextContent(
        "/storybook-book/dashboard",
      );
    });

    await userEvent.click(canvas.getByRole("link", { name: "History" }));
    await waitFor(() => {
      expect(canvas.getByTestId("router-path")).toHaveTextContent(
        "/storybook-book/history",
      );
    });

    await expect(
      canvas.queryByRole("link", { name: "Valuation Cache" }),
    ).not.toBeInTheDocument();

    for (const [name, path] of [
      ["Categories", "categories"],
      ["Asset Classes", "asset-classes"],
    ]) {
      await userEvent.click(canvas.getByRole("link", { name }));
      await waitFor(() =>
        expect(canvas.getByTestId("router-path")).toHaveTextContent(
          "/storybook-book/" + path,
        ),
      );
      await expect(canvas.getByRole("link", { name })).toHaveAttribute(
        "data-active",
        "true",
      );
    }
    await userEvent.click(canvas.getByRole("link", { name: "Settings" }));
    await waitFor(() => {
      expect(canvas.getByTestId("router-path")).toHaveTextContent(
        "/storybook-book/settings",
      );
    });

    await expect(canvas.getByText("Tools")).toBeVisible();
    const securitySearch = getSecuritySearchLink(canvasElement);
    const tools = canvas.getByRole("group", { name: "Tools" });
    await expect(tools).not.toContainElement(
      canvas.getByRole("link", { name: "Settings" }),
    );
    await expect(tools).not.toContainElement(
      canvas.getByRole("link", { name: "Admin" }),
    );
    await userEvent.click(securitySearch);
    await expect(
      await canvas.findByRole("heading", { name: "Security Search" }),
    ).toBeVisible();
    await expect(securitySearch).toHaveAttribute("data-active", "true");

    await userEvent.click(canvas.getByRole("link", { name: "Accounts" }));
    await waitFor(() => {
      expect(canvas.getByTestId("router-path")).toHaveTextContent(
        "/storybook-book/accounts",
      );
    });
    await expect(canvas.getByTestId("router-search")).toHaveTextContent(
      '"mode":"active"',
    );
    await expect(
      canvas.getByRole("link", { name: "Accounts" }),
    ).toHaveAttribute("data-active", "true");

    const adminLink = canvas.getByRole("link", { name: "Admin" });
    await expect(adminLink).toHaveAttribute("href", "/admin");
    await expect(adminLink).not.toHaveAttribute("target");
    await expect(adminLink).not.toHaveAttribute("rel");
    await expect(
      canvas.getByRole("button", { name: "Storybook Book" }),
    ).toBeInTheDocument();
    await expect(await findUserMenuButton(canvasElement)).toBeInTheDocument();

    await userEvent.click(await findUserMenuButton(canvasElement));
    const userSettingsMenuItem = await findVisibleMenuItem(
      body,
      "User Settings",
    );
    const accountSecurityLink = await findVisibleMenuItem(
      body,
      "Sign-In & Security",
    );
    await expect(accountSecurityLink).toHaveAttribute(
      "href",
      "https://tenant.logto.app/account/security?ui_locales=en",
    );
    await expect(accountSecurityLink).toHaveAttribute("target", "_blank");
    await expect(await findVisibleMenuItem(body, "Sign Out")).toBeVisible();
    await expect(userSettingsMenuItem).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => {
      expect(
        body.queryByRole("menuitem", { name: "User Settings" }),
      ).not.toBeInTheDocument();
    });

    await userEvent.click(
      canvas.getByRole("button", { name: "Storybook Book" }),
    );
    await expect(
      body.queryByRole("menuitem", { name: "Account Book Settings" }),
    ).not.toBeInTheDocument();
    await expect(await findVisibleMenuItem(body, "Create New")).toBeVisible();
    await expect(await findVisibleMenuItem(body, "Create New")).toHaveAttribute(
      "href",
      expect.stringContaining("returnTo="),
    );
    await expect(
      body.queryByRole("menuitem", { name: "Sign Out" }),
    ).not.toBeInTheDocument();
    await expect(
      await findVisibleMenuItem(body, "Create New"),
    ).not.toHaveAttribute("aria-disabled", "true");
    await userEvent.click(
      await findVisibleMenuItem(body, "Storybook Alt Book"),
    );
    await waitFor(() => {
      expect(canvas.getByTestId("router-path")).toHaveTextContent(
        "/storybook-alt-book/dashboard",
      );
    });
    await expect(
      await body.findByText("Now viewing Storybook Alt Book."),
    ).toBeVisible();

    await userEvent.click(canvas.getByRole("link", { name: "Admin" }));
    await waitFor(() => {
      expect(canvas.getByTestId("router-path")).toHaveTextContent("/admin");
    });

    await userEvent.click(await findUserMenuButton(canvasElement));
    await userEvent.click(await findVisibleMenuItem(body, "User Settings"));
    await waitFor(() => {
      expect(canvas.getByTestId("router-path")).toHaveTextContent(
        "/user-settings",
      );
    });
    await expect(canvas.getByTestId("router-search")).toHaveTextContent(
      "returnTo",
    );
  },
  name: "Route Smoke Interaction Test",
  tags: ["regression", "!autodocs"],
};

export const DesktopRailSmoke: Story = {
  parameters: {
    router: {
      initialPath: "/storybook-book/accounts?tab=ASSET&mode=active",
    },
  },
  loaders: [resetDesktopRailPreference],
  render: () => <AccountBookShellSmokeHarness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(
      await canvas.findByRole("button", { name: "Collapse Sidebar" }),
    );

    await expect(
      await canvas.findByRole("button", { name: "Expand Sidebar" }),
    ).toBeVisible();
    await waitFor(() => {
      expect(readDesktopRailPreference()).toBe("true");
    });
    await expect(canvas.queryByText("Valuation Cache")).not.toBeInTheDocument();

    const dashboardRailLink = canvas.getByRole("link", { name: "Dashboard" });
    await expect(dashboardRailLink).toBeVisible();
    await userEvent.hover(dashboardRailLink);
    await expect(await body.findByRole("tooltip")).toHaveTextContent(
      "Dashboard",
    );
    await userEvent.unhover(dashboardRailLink);

    const searchRailLink = getSecuritySearchLink(canvasElement);
    await userEvent.hover(searchRailLink);
    await waitFor(() => {
      expect(
        body.getByRole("tooltip", { name: "Security Search" }),
      ).toBeVisible();
    });
    await userEvent.unhover(searchRailLink);

    await expect(
      canvas.queryByRole("link", { name: "Valuation Cache" }),
    ).not.toBeInTheDocument();

    await userEvent.click(canvas.getByRole("link", { name: "Settings" }));
    await waitFor(() => {
      expect(canvas.getByTestId("router-path")).toHaveTextContent(
        "/storybook-book/settings",
      );
    });

    await userEvent.click(canvas.getByRole("link", { name: "Transactions" }));
    await waitFor(() => {
      expect(canvas.getByTestId("router-path")).toHaveTextContent(
        "/storybook-book/transactions",
      );
    });

    await userEvent.click(
      canvas.getByRole("button", {
        name: "Switch account book, current: Storybook Book",
      }),
    );
    await expect(
      body.queryByRole("menuitem", { name: "Account Book Settings" }),
    ).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");

    await userEvent.click(
      canvas.getByRole("button", {
        name: "Open user menu, current: Storybook User",
      }),
    );
    await expect(await findVisibleMenuItem(body, "Sign Out")).toBeVisible();
    await userEvent.keyboard("{Escape}");

    await userEvent.click(
      canvas.getByRole("button", { name: "Expand Sidebar" }),
    );
    await waitFor(() => {
      expect(readDesktopRailPreference()).toBe("false");
    });
    await expect(
      canvas.queryByRole("link", { name: "Valuation Cache" }),
    ).not.toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Settings" })).toBeVisible();
  },
  name: "Desktop Rail Smoke Interaction Test",
  tags: ["regression", "!autodocs"],
};

export const MobileFooterControlsSmoke: Story = {
  globals: { viewport: { value: "cashfolioMobile", isRotated: false } },
  loaders: [resetDesktopRailPreference],
  parameters: {
    router: {
      initialPath: "/storybook-book/accounts?tab=ASSET&mode=active",
    },
  },
  render: () => <AccountBookShellSmokeHarness />,
  play: async ({ canvasElement }) => {
    if (import.meta.env.MODE === "test") {
      await expect(window.innerWidth).toBe(390);
      await expect(window.innerHeight).toBe(844);
    }
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(
      await canvas.findByRole("button", { name: "Toggle Navigation" }),
    );
    await expect(
      await canvas.findByRole("button", { name: "Storybook Book" }),
    ).toBeVisible();
    await expect(canvas.getByText("Tools")).toBeVisible();
    await expect(getSecuritySearchLink(canvasElement)).toBeVisible();
    await expect(await findUserMenuButton(canvasElement)).toBeVisible();
    await userEvent.click(await findUserMenuButton(canvasElement));
    await expect(await findVisibleMenuItem(body, "Sign Out")).toBeVisible();
  },
  name: "Mobile Footer Controls Smoke Interaction Test",
  tags: ["regression", "!autodocs"],
};

export const ShortSidebarWithoutAdminView: Story = {
  name: "Short Sidebar Without Admin",
  globals: { viewport: { value: "cashfolioShortDesktop", isRotated: false } },
  loaders: [resetDesktopRailPreference],
  parameters: {
    router: { initialPath: "/storybook-book/securities" },
    viewport: {
      options: {
        cashfolioShortDesktop: {
          name: "Cashfolio short desktop",
          styles: { width: "1280px", height: "480px" },
        },
      },
    },
  },
  render: () => <AccountBookShellSmokeHarness canAccessAdmin={false} />,
};

export const ShortSidebarWithoutAdmin: Story = {
  ...ShortSidebarWithoutAdminView,
  name: "Short Sidebar Without Admin Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = await canvas.findByRole("link", { name: "Security Search" });
    await expect(search).toHaveAttribute("data-active", "true");
    await expect(canvas.queryByRole("link", { name: "Admin" })).toBeNull();
    const userMenu = await findUserMenuButton(canvasElement);
    const sidebar = canvas.getByRole("navigation");
    await expect(sidebar.scrollHeight).toBeGreaterThan(sidebar.clientHeight);
    userMenu.scrollIntoView({ block: "nearest" });
    // Scroll offsets can round to a whole pixel while DOM bounds are fractional.
    await expect(
      Math.round(userMenu.getBoundingClientRect().bottom),
    ).toBeLessThanOrEqual(window.innerHeight);
  },
};

export const NeutralLedgerNavigation: Story = {
  parameters: { router: { initialPath: "/storybook-book/category-id" } },
  render: () => <AccountBookShellSmokeHarness neutralLedger />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { name: "Opening Balances" }),
    ).toBeVisible();
    for (const name of [
      "Accounts",
      "Transactions",
      "Dashboard",
      "History",
      "Categories",
      "Asset Classes",
      "Settings",
      "Security Search",
    ]) {
      await expect(
        canvas.getByRole("link", {
          name: new RegExp("^" + name + "$"),
        }),
      ).not.toHaveAttribute("data-active", "true");
    }
  },
};
