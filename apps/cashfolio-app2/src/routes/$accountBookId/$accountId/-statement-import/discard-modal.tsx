import { useTranslation } from "react-i18next";
import { Button, Group, Modal, Text } from "@mantine/core";

export function StatementImportDiscardModal({
  opened,
  action,
  onClose,
  onConfirm,
}: {
  opened: boolean;
  action: "upload" | "leave";
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation("statement");
  return (
    <Modal opened={opened} onClose={onClose} title={t("discard")}>
      <Text mb="lg">{action === "upload" ? t("back") : t("leave")}</Text>
      <Group justify="flex-end">
        <Button variant="subtle" onClick={onClose}>
          {t("keep")}
        </Button>
        <Button color="red" onClick={onConfirm}>
          {action === "upload" ? t("another") : t("exit")}
        </Button>
      </Group>
    </Modal>
  );
}
