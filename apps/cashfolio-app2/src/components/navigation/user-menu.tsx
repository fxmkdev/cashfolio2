import {
  ActionIcon,
  Avatar,
  Button,
  Menu,
  Tooltip,
  type MenuItemProps,
} from "@mantine/core";
import {
  IconChevronUp,
  IconExternalLink,
  IconLogout2,
  IconShieldLock,
  IconUserCog,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { createLink, useRouteContext } from "@tanstack/react-router";
import { forwardRef, type ComponentPropsWithoutRef } from "react";
import type { AuthenticatedUserProfile } from "@/auth/user-profile";
import { SIDEBAR_WIDTH } from "@/components/layout/sidebar-dimensions";
import { localizeLogtoAccountUrl } from "@/shared/navigation/logto-locales";

const MenuItemLinkBase = forwardRef<
  HTMLAnchorElement,
  Omit<MenuItemProps, "component"> & ComponentPropsWithoutRef<"a">
>(function MenuItemLinkBase(props, ref) {
  return <Menu.Item ref={ref} {...props} component="a" />;
});

const LinkMenuItem = createLink(MenuItemLinkBase);

const triggerLabelStyle = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

export function UserMenuItems({
  userSecurityUrl,
  userSettingsReturnTo,
}: {
  userSecurityUrl: string | null;
  userSettingsReturnTo: string;
}) {
  const { t, i18n } = useTranslation("navigation");
  // Admin renders in English, but Account Center follows the customer language.
  const { i18n: customerI18n = i18n } = useRouteContext({ from: "__root__" });
  return (
    <>
      <LinkMenuItem
        leftSection={<IconUserCog size={16} />}
        to="/user-settings"
        search={{ returnTo: userSettingsReturnTo }}
        preload={false}
      >
        {t("userSettings:heading")}
      </LinkMenuItem>
      {userSecurityUrl && (
        <Menu.Item
          component="a"
          href={localizeLogtoAccountUrl(userSecurityUrl, customerI18n.language)}
          target="_blank"
          rel="noopener noreferrer"
          leftSection={<IconShieldLock size={16} />}
          rightSection={<IconExternalLink size={16} />}
        >
          {t("security")}
        </Menu.Item>
      )}
      <Menu.Divider />
      <form action="/api/logto/sign-out" method="post">
        <Menu.Item
          component="button"
          type="submit"
          leftSection={<IconLogout2 size={16} />}
        >
          {t("common:signOut")}
        </Menu.Item>
      </form>
    </>
  );
}

export function UserMenu({
  userSecurityUrl,
  collapsed = false,
  userProfile,
  userSettingsReturnTo,
}: {
  userSecurityUrl: string | null;
  collapsed?: boolean;
  userProfile: AuthenticatedUserProfile;
  userSettingsReturnTo: string;
}) {
  const { t } = useTranslation("common");
  return (
    <Menu position="top-end" width={collapsed ? SIDEBAR_WIDTH : "target"}>
      <Menu.Target>
        {collapsed ? (
          <Tooltip label={userProfile.displayName} position="right">
            <ActionIcon
              aria-label={t("openUserMenu", { name: userProfile.displayName })}
              size="lg"
              variant="default"
            >
              <Avatar src={userProfile.avatarUrl} alt="" size={24} radius="xl">
                {userProfile.initials}
              </Avatar>
            </ActionIcon>
          </Tooltip>
        ) : (
          <Button
            variant="default"
            leftSection={
              <Avatar src={userProfile.avatarUrl} alt="" size={24} radius="xl">
                {userProfile.initials}
              </Avatar>
            }
            rightSection={<IconChevronUp size={16} />}
            fullWidth
          >
            <span style={triggerLabelStyle}>{userProfile.displayName}</span>
          </Button>
        )}
      </Menu.Target>
      <Menu.Dropdown style={{ maxWidth: collapsed ? SIDEBAR_WIDTH : "100%" }}>
        <UserMenuItems
          userSecurityUrl={userSecurityUrl}
          userSettingsReturnTo={userSettingsReturnTo}
        />
      </Menu.Dropdown>
    </Menu>
  );
}
