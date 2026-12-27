# Adding and checking translations

The app defaults to English. Use **Language** in Storybook to preview English
and German. Try **Screens / User / Settings** or **Screens / Transactions /
Booking Count**. **Regional Format** controls dates and numbers separately.

## Language selection

The [deployment settings](deployment.md#display-language) control which
languages the server accepts and how new users start. The settings response
includes the saved `language` and `enabledLanguages`. Send `{ language }` to
preserve Regional Format, or `{ language, locale }` to change both preferences.
Neither request writes to Logto. Profile edits preserve omitted identity fields.
Omitting `language` from a profile save preserves it. The selector belongs to
[package 3b](multilingual-ui.md#3b-customer-onboarding).

The root route resolves the language once before child loaders and titles. With
multiple languages enabled, it reads the preference from an unexpired session
without refreshing credentials or requiring sign-in. An unavailable saved choice
or a failed lookup falls back to English. Anonymous visitors and users with
`language = NULL` get the first enabled language in browser priority order,
ignoring zero weights. For example, `fr-CH, de;q=0.8` selects German when
available while Regional Format can still be Swiss French.

Admin uses an English provider without changing the customer preference. The
standalone 404 uses the request language, including before sign-in.

## Add a message

1. Choose a stable key in the feature namespace. Reserve `common` for controls
   shared across features. Use literal keys so the extractor can find them.

   ```tsx
   const { t } = useTranslation("transactions");
   return t("bookingCount", { count });
   ```

2. Run `pnpm --filter cashfolio-app2 i18n:extract` from the repository root.
   Review the diff in [English](../src/locales/en.json) and
   [German](../src/locales/de.json). Fill in both catalogs and commit them with
   the feature. Use complete messages and named parameters. Pass the numeric
   `count` for plural selection. For example, German uses `"{{count}} Buchung"`
   for `bookingCount_one` and `"{{count}} Buchungen"` for `bookingCount_other`.
3. Run `pnpm --filter cashfolio-app2 i18n:check`. CI checks for stale keys,
   missing translations and inconsistent parameters. The
   [catalog unit test](../src/i18n.test.ts) rejects blank strings in both
   catalogs and checks each plural form separately. Keep the same named
   parameters in each matching pair. Add tests for the rendered message in both
   languages. Check accessible names and titles alongside visible text.

After a rebase, reconcile reviewed wording in both catalogs before extracting.
Extraction preserves values for existing keys and removes unused keys. Check
deletions carefully when renaming keys. Run extraction again to confirm there
are no further changes. Avoid `--sync-all`, which can clear translations.

## Rendering and fallback

[Each router](../src/router.tsx) creates its own
[i18next instance](../src/i18n.ts) and supplies it through `I18nextProvider`.
The two small JSON catalogs ship in both bundles. TanStack serializes the
server's display language with the page. Its hydration hook restores that
language before the browser builds titles or renders React components.

Missing or empty German messages fall back to English once i18next has tried the
available German forms. For example, if `bookingCount_one` is missing or empty,
i18next tries German `bookingCount_other` first. This produces the incorrect “1
Buchungen”. Only when both forms are unavailable does it use English “1
booking”. Check each plural form in both languages.

Outside React, use the request's translator. For example, the
[User Settings title](../src/routes/user-settings.tsx) calls
`match.context.i18n.t("userSettings:heading")`. Keep translated strings out of
shared caches. Pass user content such as transaction descriptions as parameters
and let React escape the result.
