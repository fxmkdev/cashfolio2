import { useTranslation } from "react-i18next";
import { Button, Group } from "@mantine/core";
import type { Organizer } from "./use-organizer";

export function OrganizerActions({
  organizer,
  onDone,
  blocked = false,
}: {
  organizer: Organizer;
  onDone: () => void;
  blocked?: boolean;
}) {
  const { t } = useTranslation("common");
  return (
    <Group
      justify="flex-end"
      gap="md"
      role="toolbar"
      aria-label={t("organizeActions")}
    >
      <Button
        variant="default"
        disabled={organizer.pending || blocked}
        onClick={onDone}
      >
        {t("done")}
      </Button>
    </Group>
  );
}
