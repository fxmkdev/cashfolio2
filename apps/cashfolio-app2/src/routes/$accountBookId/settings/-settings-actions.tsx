import { useTranslation } from "react-i18next";
import { Button, Menu } from "@mantine/core";
import { IconDots, IconTrash } from "@tabler/icons-react";
import { useRef, useState } from "react";
import { useHydrated } from "@/hooks/use-hydrated";
import { DeleteAccountBookModal } from "./-delete-account-book-modal";

export function SettingsActions(args: {
  accountBookName: string;
  viewerCount?: number;
  onDelete: (values: { confirmationName: string }) => Promise<void>;
  onRefreshConstraints?: () => Promise<void>;
}) {
  const { t } = useTranslation("bookSettings");
  const isHydrated = useHydrated();
  const [menuOpened, setMenuOpened] = useState(false);
  const [deleteModalOpened, setDeleteModalOpened] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  return (
    <>
      <Menu
        opened={menuOpened}
        onChange={setMenuOpened}
        position="bottom-end"
        withinPortal
        returnFocus={false}
        onExitTransitionEnd={() => {
          // A newly opened dialog owns focus while the menu finishes closing.
          const active = document.activeElement;
          if (
            active === document.body ||
            dropdownRef.current?.contains(active)
          ) {
            triggerRef.current?.focus({ preventScroll: true });
          }
        }}
      >
        <Menu.Target>
          <Button
            ref={triggerRef}
            variant="subtle"
            color="gray"
            size="sm"
            aria-label={t("bookSettings:moreActions")}
            rightSection={<IconDots size={16} aria-hidden="true" />}
            disabled={!isHydrated || isSubmitting}
          >
            {t("bookSettings:more")}
          </Button>
        </Menu.Target>
        <Menu.Dropdown ref={dropdownRef}>
          <Menu.Item
            color="red"
            leftSection={<IconTrash size={16} aria-hidden="true" />}
            onClick={() => {
              triggerRef.current?.focus({ preventScroll: true });
              setDeleteModalOpened(true);
            }}
          >
            {t("bookSettings:deleteAction")}
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
      <DeleteAccountBookModal
        viewerCount={args.viewerCount}
        opened={deleteModalOpened}
        accountBookName={args.accountBookName}
        onClose={() => setDeleteModalOpened(false)}
        onConfirm={args.onDelete}
        onRefreshConstraints={args.onRefreshConstraints}
        onSubmittingChange={setIsSubmitting}
      />
    </>
  );
}
