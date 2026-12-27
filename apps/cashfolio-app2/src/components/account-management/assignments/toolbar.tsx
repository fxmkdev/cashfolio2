import { useTranslation } from "react-i18next";
import { Button, Group, Text, Tooltip, VisuallyHidden } from "@mantine/core";
import { useId } from "react";
import type { BulkAccountActions } from "./use-bulk-actions";

export function BulkAccountToolbar({
  actions,
}: {
  actions: BulkAccountActions;
}) {
  const { t } = useTranslation("bulkActions");
  const trackingMethodHintId = useId();
  if (!actions.selectedCount) return null;
  return (
    <Group mb="sm" role="toolbar" aria-label={t("accountActions")}>
      <Text size="sm" role="status">
        {t("selectedAccounts", { count: actions.selectedCount })}
      </Text>
      <Button variant="light" onClick={actions.openAssetClass}>
        {t("setClass")}
      </Button>
      <Tooltip
        label={t("trackingHint")}
        disabled={actions.trackingMethodEligibleCount > 0}
      >
        <span>
          <Button
            variant="light"
            onClick={actions.openTrackingMethod}
            disabled={!actions.trackingMethodEligibleCount}
            aria-describedby={
              !actions.trackingMethodEligibleCount
                ? trackingMethodHintId
                : undefined
            }
          >
            {t("setTracking")}
          </Button>
        </span>
      </Tooltip>
      {!actions.trackingMethodEligibleCount && (
        <VisuallyHidden id={trackingMethodHintId}>
          {t("trackingHint")}
        </VisuallyHidden>
      )}
      <Button variant="subtle" onClick={actions.clearSelection}>
        {t("common:clearSelection")}
      </Button>
    </Group>
  );
}
