import { useRouter } from "@tanstack/react-router";
import { useContext } from "react";
import { I18nContext, useTranslation } from "react-i18next";
import styles from "./route-error-page.module.css";

// A failed root loader can render outside both the i18n and Mantine providers.
export function RouteErrorPage() {
  const router = useRouter();
  const provider = useContext(I18nContext);
  const { t, i18n } = useTranslation("routeError", {
    i18n: provider?.i18n ?? router.options.context.i18n,
  });
  return (
    <section className={styles.error} lang={i18n.language} role="alert">
      <h1>{t("heading")}</h1>
      <p>{t("description")}</p>
      <a href="/">{t("notFound:goToApp")}</a>
    </section>
  );
}
