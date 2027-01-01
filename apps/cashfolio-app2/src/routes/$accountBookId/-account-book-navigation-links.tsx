import { useTranslation } from "react-i18next";
import { Divider, Stack, Text, Tooltip } from "@mantine/core";
import {
  IconAdjustments,
  IconReceipt,
  IconDashboard,
  IconChartBar,
  IconChartLine,
  IconListDetails,
  IconSettings,
  IconTags,
  IconStack2,
} from "@tabler/icons-react";
import {
  forwardRef,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import { LinkNavLink } from "@/components/navigation/link-nav-link";
import type {
  AccountBookSection,
  AccountsLinkSearch,
  CategoriesLinkSearch,
} from "./-route-helpers";

type AccountBookNavigationLink = {
  section: Exclude<AccountBookSection, "user-settings"> | "admin";
  label: string;
  icon: (size: number) => ReactNode;
};

type AccountBookNavigationLinksProps = {
  accountBookId: string;
  activeSection: AccountBookSection | null;
  accountsLinkSearch: AccountsLinkSearch;
  categoriesLinkSearch?: CategoriesLinkSearch;
  collapsed: boolean;
  onNavigate: () => void;
  periodLinkSearch: {
    period?: string;
  };
};

export function AccountBookNavigationLinks(
  props: AccountBookNavigationLinksProps,
) {
  const { t } = useTranslation("navigation");
  const navigationLinks: AccountBookNavigationLink[] = [
    {
      section: "dashboard",
      label: t("dashboard"),
      icon: (size) => <IconDashboard size={size} />,
    },
    {
      section: "accounts",
      label: t("accounts"),
      icon: (size) => <IconListDetails size={size} />,
    },
    {
      section: "transactions",
      label: t("transactions"),
      icon: (size) => <IconReceipt size={size} />,
    },
    {
      section: "history",
      label: t("history"),
      icon: (size) => <IconChartBar size={size} />,
    },
  ];
  const organizationLinks: AccountBookNavigationLink[] = [
    {
      section: "categories",
      label: t("assetClasses:categories"),
      icon: (size) => <IconTags size={size} />,
    },
    {
      section: "asset-classes",
      label: t("organize:classesLabel"),
      icon: (size) => <IconStack2 size={size} />,
    },
  ];
  const settings: AccountBookNavigationLink = {
    section: "settings",
    label: t("settings"),
    icon: (size) => <IconSettings size={size} />,
  };
  return (
    <>
      <AccountBookNavigationLinkList {...props} links={navigationLinks} />
      <Divider />
      <AccountBookNavigationLinkList {...props} links={organizationLinks} />
      <Divider />
      <AccountBookNavigationLinkList {...props} links={[settings]} />
    </>
  );
}

export function AccountBookFooterNavigationLinks({
  canAccessAdmin,
  ...props
}: AccountBookNavigationLinksProps & { canAccessAdmin: boolean }) {
  const { t } = useTranslation("navigation");
  const toolNavigationLinks: AccountBookNavigationLink[] = [
    {
      section: "securities",
      label: t("securities"),
      icon: (size) => <IconChartLine size={size} />,
    },
  ];

  const adminNavigationLinks: AccountBookNavigationLink[] = [
    {
      section: "admin",
      label: t("admin"),
      icon: (size) => <IconAdjustments size={size} />,
    },
  ];

  return (
    <>
      <Stack gap="xs" role="group" aria-label={t("tools")}>
        <Text
          c="dimmed"
          fw={600}
          px="xs"
          size="xs"
          hiddenFrom={props.collapsed ? "sm" : undefined}
        >
          {t("tools")}
        </Text>
        <AccountBookNavigationLinkList {...props} links={toolNavigationLinks} />
      </Stack>
      <Divider />
      {canAccessAdmin ? (
        <AccountBookNavigationLinkList
          {...props}
          links={adminNavigationLinks}
        />
      ) : null}
    </>
  );
}

function AccountBookNavigationLinkList({
  collapsed,
  links,
  ...props
}: AccountBookNavigationLinksProps & { links: AccountBookNavigationLink[] }) {
  return (
    <>
      <Stack gap="xs" hiddenFrom={collapsed ? "sm" : undefined}>
        {links.map((link) => (
          <AccountBookNavigationLinkItem
            key={link.section}
            {...props}
            link={link}
          />
        ))}
      </Stack>
      {collapsed ? (
        <Stack align="center" gap="xs" visibleFrom="sm">
          {links.map((link) => (
            <Tooltip key={link.section} label={link.label} position="right">
              <AccountBookNavigationLinkItem {...props} collapsed link={link} />
            </Tooltip>
          ))}
        </Stack>
      ) : null}
    </>
  );
}

type AccountBookNavigationLinkItemOwnProps = {
  accountBookId: string;
  activeSection: AccountBookSection | null;
  accountsLinkSearch: AccountsLinkSearch;
  categoriesLinkSearch?: CategoriesLinkSearch;
  collapsed?: boolean;
  link: AccountBookNavigationLink;
  onNavigate: () => void;
  periodLinkSearch: {
    period?: string;
  };
};

type AccountBookNavigationLinkItemProps =
  AccountBookNavigationLinkItemOwnProps &
    Pick<
      ComponentPropsWithoutRef<"a">,
      | "aria-describedby"
      | "className"
      | "onBlur"
      | "onFocus"
      | "onMouseEnter"
      | "onMouseLeave"
      | "onMouseMove"
      | "onPointerEnter"
      | "onPointerLeave"
      | "onTouchStart"
      | "style"
      | "tabIndex"
    >;

const AccountBookNavigationLinkItem = forwardRef<
  HTMLAnchorElement,
  AccountBookNavigationLinkItemProps
>(function AccountBookNavigationLinkItem(
  {
    accountBookId,
    activeSection,
    accountsLinkSearch,
    categoriesLinkSearch,
    collapsed = false,
    link,
    onNavigate,
    periodLinkSearch,
    ...triggerProps
  },
  ref,
) {
  const sharedProps = {
    ...triggerProps,
    "aria-label": collapsed ? link.label : undefined,
    active: activeSection === link.section,
    label: collapsed ? "" : link.label,
    leftSection: link.icon(collapsed ? 18 : 16),
    onClick: onNavigate,
    ref,
    styles: collapsed
      ? {
          root: { justifyContent: "center", width: 40 },
          section: { marginInlineEnd: 0 },
        }
      : undefined,
  };

  switch (link.section) {
    case "accounts":
      return (
        <LinkNavLink
          {...sharedProps}
          to="/$accountBookId/accounts"
          params={{ accountBookId }}
          search={accountsLinkSearch}
        />
      );
    case "transactions":
      return (
        <LinkNavLink
          {...sharedProps}
          to="/$accountBookId/transactions"
          params={{ accountBookId }}
          search={periodLinkSearch}
        />
      );
    case "dashboard":
      return (
        <LinkNavLink
          {...sharedProps}
          to="/$accountBookId/dashboard"
          params={{ accountBookId }}
          search={periodLinkSearch}
        />
      );
    case "history":
      return (
        <LinkNavLink
          {...sharedProps}
          to="/$accountBookId/history"
          params={{ accountBookId }}
        />
      );
    case "securities":
      return (
        <LinkNavLink
          {...sharedProps}
          to="/$accountBookId/securities"
          params={{ accountBookId }}
        />
      );
    case "categories":
      return (
        <LinkNavLink
          {...sharedProps}
          to="/$accountBookId/categories"
          params={{ accountBookId }}
          search={
            categoriesLinkSearch ?? {
              tab: "EQUITY-INCOME",
              showArchived: false,
            }
          }
        />
      );
    case "asset-classes":
      return (
        <LinkNavLink
          {...sharedProps}
          to="/$accountBookId/asset-classes"
          params={{ accountBookId }}
        />
      );
    case "settings":
      return (
        <LinkNavLink
          {...sharedProps}
          to="/$accountBookId/settings"
          params={{ accountBookId }}
        />
      );
    case "admin":
      return <LinkNavLink {...sharedProps} to="/admin" />;
    default:
      return assertNever(link.section);
  }
});

function assertNever(value: never): never {
  throw new Error(`Unhandled account book navigation section: ${value}`);
}
