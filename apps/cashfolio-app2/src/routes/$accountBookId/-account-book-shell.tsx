import {
  ActionIcon,
  AppShell,
  Burger,
  Divider,
  Group,
  Stack,
  Text,
  Tooltip,
  type TextProps,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { useTranslation } from "react-i18next";
import { notifications } from "@mantine/notifications";
import {
  IconCheck,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
} from "@tabler/icons-react";
import { useEffect, useState, type ReactNode } from "react";
import type { AuthenticatedUserProfile } from "@/auth/user-profile";
import type { UserAccountBookOption } from "@/server/home";
import { UserMenu } from "@/components/navigation/user-menu";
import {
  AccountBookFooterNavigationLinks,
  AccountBookNavigationLinks,
} from "./-account-book-navigation-links";
import { consumePendingAccountBookSwitch } from "./-account-book-switch-notification";
import { AccountBookSwitcherMenu } from "./-account-book-switcher-menu";
import {
  DESKTOP_RAIL_COLLAPSED_STORAGE_KEY,
  getActiveSection,
  parseDesktopRailCollapsedPreference,
  type AccountsLinkSearch,
  type CategoriesLinkSearch,
  type AccountBookSection,
} from "./-route-helpers";
import {
  SIDEBAR_RAIL_WIDTH,
  SIDEBAR_WIDTH,
} from "@/components/layout/sidebar-dimensions";

export type AccountBookShellProps = {
  userSecurityUrl: string | null;
  accountBookId: string;
  canAccessAdmin: boolean;
  currentHref: string;
  pathname: string;
  accountBooks: UserAccountBookOption[];
  appVersion: string;
  userProfile: AuthenticatedUserProfile;
  accountsLinkSearch: AccountsLinkSearch;
  categoriesLinkSearch?: CategoriesLinkSearch;
  activeSection?: AccountBookSection | null;
  periodLinkSearch: {
    period?: string;
  };
  children: ReactNode;
};

function useDesktopRailPreference() {
  const [desktopRailCollapsed, setDesktopRailCollapsed] = useState(false);
  const [desktopRailPreferenceHydrated, setDesktopRailPreferenceHydrated] =
    useState(false);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    try {
      setDesktopRailCollapsed(
        parseDesktopRailCollapsedPreference(
          window.localStorage.getItem(DESKTOP_RAIL_COLLAPSED_STORAGE_KEY),
        ),
      );
    } catch {
      setDesktopRailCollapsed(false);
    } finally {
      setDesktopRailPreferenceHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!desktopRailPreferenceHydrated || typeof window === "undefined") {
      return;
    }

    try {
      window.localStorage.setItem(
        DESKTOP_RAIL_COLLAPSED_STORAGE_KEY,
        desktopRailCollapsed ? "true" : "false",
      );
    } catch {
      // Ignore storage persistence failures so navigation remains usable.
    }
  }, [desktopRailCollapsed, desktopRailPreferenceHydrated]);

  const toggleDesktopRail = () =>
    setDesktopRailCollapsed((isCollapsed) => !isCollapsed);
  return { desktopRailCollapsed, toggleDesktopRail };
}

export function AccountBookShell({
  userSecurityUrl,
  accountBookId,
  canAccessAdmin,
  currentHref,
  pathname,
  accountBooks,
  appVersion,
  userProfile,
  accountsLinkSearch,
  categoriesLinkSearch,
  activeSection: resolvedActiveSection,
  periodLinkSearch,
  children,
}: AccountBookShellProps) {
  const { t } = useTranslation("navigation");
  const [mobileOpened, { toggle: toggleMobile, close: closeMobile }] =
    useDisclosure(false);
  const { desktopRailCollapsed, toggleDesktopRail } =
    useDesktopRailPreference();
  const activeSection =
    resolvedActiveSection === undefined
      ? getActiveSection({ pathname, accountBookId })
      : resolvedActiveSection;
  const accountBookSwitcherMenuProps = {
    accountBookId,
    accountBooks,
    createNewReturnTo: currentHref,
  };
  const toggleLabel = desktopRailCollapsed ? t("expand") : t("collapse");
  const desktopRailToggle = (
    <Tooltip label={toggleLabel} position="right">
      <ActionIcon
        aria-label={toggleLabel}
        onClick={toggleDesktopRail}
        variant="subtle"
        visibleFrom="sm"
      >
        {desktopRailCollapsed ? (
          <IconLayoutSidebarLeftExpand size={18} />
        ) : (
          <IconLayoutSidebarLeftCollapse size={18} />
        )}
      </ActionIcon>
    </Tooltip>
  );

  useEffect(() => {
    const pendingAccountBookSwitch =
      consumePendingAccountBookSwitch(accountBookId);

    if (!pendingAccountBookSwitch) {
      return;
    }

    notifications.show({
      color: "green",
      icon: <IconCheck size={16} />,
      title: t("switched"),
      message: t("viewing", { name: pendingAccountBookSwitch.accountBookName }),
      withBorder: true,
    });
  }, [accountBookId, t]);

  return (
    <AppShell
      padding="md"
      header={{
        height: { base: 56, sm: 0 },
        collapsed: false,
      }}
      navbar={{
        width: {
          base: SIDEBAR_WIDTH,
          sm: desktopRailCollapsed ? SIDEBAR_RAIL_WIDTH : SIDEBAR_WIDTH,
        },
        breakpoint: "sm",
        collapsed: { mobile: !mobileOpened, desktop: false },
      }}
    >
      <AppShell.Header hiddenFrom="sm">
        <Group h="100%" px="md" align="center">
          <Burger
            opened={mobileOpened}
            onClick={toggleMobile}
            aria-label={t("toggle")}
            size="sm"
          />
          <CashfolioTitle appVersion={appVersion} />
        </Group>
      </AppShell.Header>

      <AppShell.Navbar
        p={{ base: "sm", sm: desktopRailCollapsed ? "xs" : "sm" }}
        style={{ overflowY: "auto" }}
      >
        <AppShell.Section grow>
          <Stack gap="xs">
            {desktopRailCollapsed ? (
              <>
                <Group px="xs" pt="xs" wrap="nowrap" hiddenFrom="sm">
                  <CashfolioTitle appVersion={appVersion} size="xl" />
                </Group>
                <Group justify="center" pt="xs" visibleFrom="sm">
                  {desktopRailToggle}
                </Group>
              </>
            ) : (
              <Group
                align="center"
                gap="xs"
                justify="space-between"
                px="xs"
                pt="xs"
                wrap="nowrap"
              >
                <CashfolioTitle appVersion={appVersion} size="xl" />
                {desktopRailToggle}
              </Group>
            )}
            {desktopRailCollapsed ? (
              <>
                <Stack gap="xs" hiddenFrom="sm">
                  <AccountBookSwitcherMenu {...accountBookSwitcherMenuProps} />
                </Stack>
                <Group justify="center" visibleFrom="sm">
                  <AccountBookSwitcherMenu
                    {...accountBookSwitcherMenuProps}
                    collapsed
                  />
                </Group>
              </>
            ) : (
              <AccountBookSwitcherMenu {...accountBookSwitcherMenuProps} />
            )}
            <Divider />
            <AccountBookNavigationLinks
              accountBookId={accountBookId}
              activeSection={activeSection}
              accountsLinkSearch={accountsLinkSearch}
              categoriesLinkSearch={categoriesLinkSearch}
              collapsed={desktopRailCollapsed}
              onNavigate={closeMobile}
              periodLinkSearch={periodLinkSearch}
            />
          </Stack>
        </AppShell.Section>

        <AppShell.Section>
          <Stack gap="xs" pt="sm">
            <AccountBookFooterNavigationLinks
              accountBookId={accountBookId}
              activeSection={activeSection}
              accountsLinkSearch={accountsLinkSearch}
              canAccessAdmin={canAccessAdmin}
              collapsed={desktopRailCollapsed}
              onNavigate={closeMobile}
              periodLinkSearch={periodLinkSearch}
            />
            {desktopRailCollapsed ? (
              <>
                <Stack gap="xs" hiddenFrom="sm">
                  <UserMenu
                    userSecurityUrl={userSecurityUrl}
                    userSettingsReturnTo={currentHref}
                    userProfile={userProfile}
                  />
                </Stack>
                <Group justify="center" visibleFrom="sm">
                  <UserMenu
                    userSecurityUrl={userSecurityUrl}
                    userSettingsReturnTo={currentHref}
                    userProfile={userProfile}
                    collapsed
                  />
                </Group>
              </>
            ) : (
              <UserMenu
                userSecurityUrl={userSecurityUrl}
                userSettingsReturnTo={currentHref}
                userProfile={userProfile}
              />
            )}
          </Stack>
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Main
        style={{
          display: "flex",
          flexDirection: "column",
          height: "100dvh",
          minHeight: 0,
        }}
      >
        {children}
      </AppShell.Main>
    </AppShell>
  );
}

type CashfolioTitleProps = {
  appVersion: string;
  size?: TextProps["size"];
  px?: TextProps["px"];
  pt?: TextProps["pt"];
};

function CashfolioTitle({ appVersion, size, px, pt }: CashfolioTitleProps) {
  const { t } = useTranslation("navigation");
  return (
    <Tooltip label={t("version", { version: appVersion })}>
      <Text
        aria-label={t("appVersion", { version: appVersion })}
        component="span"
        fw={600}
        px={px}
        pt={pt}
        size={size}
        style={{
          cursor: "help",
          display: "inline-flex",
          outlineOffset: 2,
        }}
        tabIndex={0}
      >
        Cashfolio
      </Text>
    </Tooltip>
  );
}
