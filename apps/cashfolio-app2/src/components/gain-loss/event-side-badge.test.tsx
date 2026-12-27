import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vitest";
import { createAppI18n } from "@/i18n";
import { EventSideBadge } from "./event-side-badge";

it.each([
  ["flat", "Sin cambio"],
  ["buy", "Compra"],
  ["sell", "Venta"],
  ["transfer", "Transferencia"],
] as const)("labels the %s event in Spanish", (side, label) => {
  const markup = renderToStaticMarkup(
    <I18nextProvider i18n={createAppI18n("es")}>
      <MantineProvider>
        <EventSideBadge side={side} />
      </MantineProvider>
    </I18nextProvider>,
  );
  expect(markup).toContain(`>${label}<`);
});
