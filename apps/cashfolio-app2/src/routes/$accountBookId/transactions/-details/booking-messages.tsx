import { VisuallyHidden } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { TransactionsRow } from "../-page-types";

export function BookingCount({ count }: { count: number }) {
  const { t } = useTranslation("transactions");
  return t("bookingCount", { count });
}

export function BookingAnnouncement({
  transaction,
}: {
  transaction: TransactionsRow | undefined;
}) {
  const { t } = useTranslation("transactions");
  return (
    <VisuallyHidden
      role="status"
      aria-label={t("detailsAnnouncementLabel")}
      aria-live="polite"
      aria-atomic="true"
    >
      {transaction
        ? t("detailsAnnouncement", {
            description: transaction.description || t("untitled"),
            count: transaction.bookings.length,
          })
        : ""}
    </VisuallyHidden>
  );
}
