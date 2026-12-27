import { Badge } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { EventSide } from "./types";

export function EventSideBadge({ side }: { side: EventSide }) {
  const { t } = useTranslation("reports");
  switch (side) {
    case "buy":
      return (
        <Badge color="green" variant="light">
          {t("buy")}
        </Badge>
      );
    case "sell":
      return (
        <Badge color="red" variant="light">
          {t("sell")}
        </Badge>
      );
    case "transfer":
      return (
        <Badge color="blue" variant="light">
          {t("transfer")}
        </Badge>
      );
    case "flat":
      return <Badge variant="light">{t("flat")}</Badge>;
  }
}
