import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import { notifications } from "@mantine/notifications";
import type { AccountTrackingMethod } from "@/.prisma-client/enums";
import type { BulkAccountActionOptions } from "./types";
import type { useBulkAccountSelection } from "../grid/use-bulk-selection";
import {
  createAccountBulkActionTarget,
  createTrackingMethodBulkActionTarget,
  type AccountBulkActionTarget,
  type TrackingMethodBulkActionTarget,
} from "./targets";
type Selection = ReturnType<typeof useBulkAccountSelection>;

async function applyTrackingMethod(
  args: BulkAccountActionOptions,
  target: TrackingMethodBulkActionTarget,
  value: AccountTrackingMethod,
  t: TFunction<"notifications">,
  onSuccess: () => void,
) {
  await args.submitTrackingMethod(target.accountIds, value);
  onSuccess();
  args.invalidate();
  const count = target.accountIds.length;
  notifications.show({
    color: "green",
    message: t("trackingUpdated", { count }),
  });
}

async function applyAssetClass(
  args: BulkAccountActionOptions,
  target: AccountBulkActionTarget,
  value: string | null,
  t: TFunction<"notifications">,
  onSuccess: () => void,
) {
  await args.submitAssetClass(target.accountIds, value);
  onSuccess();
  args.invalidate();
  const count = target.accountIds.length;
  notifications.show({
    color: "green",
    message: t("classUpdated", { count }),
  });
}

export function useBulkAssignmentActions(
  args: BulkAccountActionOptions,
  selection: Selection,
) {
  const { t } = useTranslation("notifications");
  const [assetClassTarget, setAssetClassTarget] =
    useState<AccountBulkActionTarget>();
  const [trackingMethodTarget, setTrackingMethodTarget] =
    useState<TrackingMethodBulkActionTarget>();
  const { clearSelection, selectedAccounts } = selection;
  useEffect(() => {
    setAssetClassTarget(undefined);
    setTrackingMethodTarget(undefined);
  }, [args.scopeKey, clearSelection]);
  return {
    assetClassTarget,
    trackingMethodTarget,
    openAssetClass: () => {
      if (selectedAccounts.length)
        setAssetClassTarget(createAccountBulkActionTarget(selectedAccounts));
    },
    openTrackingMethod: () => {
      const target = createTrackingMethodBulkActionTarget(selectedAccounts);
      if (target.accountIds.length) setTrackingMethodTarget(target);
    },
    close: () => {
      setAssetClassTarget(undefined);
      setTrackingMethodTarget(undefined);
    },
    onRefreshConstraints: args.onRefreshConstraints,
    applyTrackingMethod: async (value: AccountTrackingMethod) => {
      if (!trackingMethodTarget) return;
      await applyTrackingMethod(args, trackingMethodTarget, value, t, () => {
        setTrackingMethodTarget(undefined);
        clearSelection();
      });
    },
    applyAssetClass: async (value: string | null) => {
      if (!assetClassTarget) return;
      await applyAssetClass(args, assetClassTarget, value, t, () => {
        setAssetClassTarget(undefined);
        clearSelection();
      });
    },
  };
}
