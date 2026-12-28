# Adding and checking translations

The app defaults to English. Use **Language** in Storybook to preview English,
German, and Latin American Spanish. Try **Screens / User / Settings** or
**Screens / Transactions / Booking Count**. **Regional Format** controls dates
and numbers separately.

## Language selection

The [deployment settings](deployment.md#display-language) control which
languages the server accepts and how new users start. The settings response
includes the saved `language` and `enabledLanguages`. Send `{ language }` to
preserve Regional Format, or `{ language, locale }` to change both preferences.
Only edited profile fields are validated and sent to Logto. If the profile
cannot load, the user can still change local preferences. Omitted values stay
unchanged. In particular, never send the browser's suggested format for a
language-only change. A null `User.locale` follows each browser's regional
format. Explicitly selecting the displayed format pins that choice on **Save**,
even when it matches the current browser.

Before the first book, choosing a language saves it immediately. User Settings
applies changes on **Save**. Both use the display language resolved by the
server after saving, including for **Use Browser Language**. Update i18next and
invalidate the router so current and preloaded views pick up the change. If the
save fails, keep the previous language and the user's draft.

If the creation response is lost, ask the user to check saved books before
retrying. Once creation is confirmed, offer a direct link to the new book if
navigation fails.

The root route resolves the language once before child loaders and titles. With
multiple languages enabled, it reads the preference from an unexpired session
without refreshing credentials or requiring sign-in. An unavailable saved choice
or a failed lookup falls back to English. Anonymous visitors and users with
`language = NULL` get the first enabled language in browser priority order,
ignoring zero weights. For example, `fr-CH, de;q=0.8` selects German when
available while Regional Format can still be Swiss French.

Admin uses an English provider without changing the customer preference. The
standalone 404 uses the request language, including before sign-in.

### Spanish regional formats

**Español (Latinoamérica)** uses the `es` catalog for every Spanish browser
preference, including `es-ES`. Regional Format matches the exact supported tag
independently. The [format list](../src/user-locale.ts) includes all 18
Spanish-speaking Latin American countries, Puerto Rico (`es-PR`), and Latin
America (`es-419`). Plain `es` and unsupported Spanish regions still use Spain
(`es-ES`) for formatting.

For example, the same amount appears as `12,345.67` in Mexico and `12.345,67` in
Argentina. These formats also control input. A saved format takes priority.
Anyone following their browser can get a new regional match even with an English
or German interface. Stored amounts and accounting days stay unchanged.

## Latin American Spanish glossary

Use one Spanish catalog across the region. Address the reader as **tú**, use
sentence case for labels and titles, and prefer familiar terms across countries.
Use infinitives for actions and direct instructions for errors. Leave currency
codes, confirmation values, and field names in CSV configuration unchanged.

| English               | Spanish                  | Usage                                                                                                         |
| --------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Account book          | Libro de cuentas         | A collection of financial accounts.                                                                           |
| Account               | Cuenta                   | Use _cuenta de Cashfolio_ for a sign-in identity.                                                             |
| Transaction / Booking | Transacción / Apunte     | Each transaction contains individual entries.                                                                 |
| Debit / Credit        | Debe / Haber             | Accounting sides, independent of the sign of a balance.                                                       |
| Reference currency    | Moneda de referencia     | Keep this separate from the trading currency.                                                                 |
| Security              | Valor bursátil           | Use _seguridad_ for sign-in security.                                                                         |
| Asset class           | Clase de activo          | Use _Renta variable_ for Equities and _Renta fija_ for Fixed Income.                                          |
| Gain/Loss             | Ganancia/pérdida         | Use _G/P_ when space is limited.                                                                              |
| Return                | Rendimiento              | Money-weighted percentage return on an investment.                                                            |
| Total Return          | Resultado total          | Savings plus gains or losses, expressed in the reference currency.                                            |
| Period-End Rate       | Valor unitario al cierre | Value per unit, including security and cryptocurrency prices. Reserve _tipo de cambio_ for currency exchange. |
| Statement             | Estado de cuenta         | Use the file's own number and date formats for imports.                                                       |

Spanish cardinal plurals include `_one`, `_many` (whole millions), and `_other`.
Keep the same named parameters in corresponding forms.

## German glossary

Use one German catalog for Germany, Austria and Switzerland. Use formal **Sie**
and standard German spelling, including **ß** after a long vowel or diphthong.
Swiss readers normally use **ss** in its place. Use familiar wording across the
three countries and keep regional date and number formats independent of
spelling.

| English               | German                | Usage                                                                                             |
| --------------------- | --------------------- | ------------------------------------------------------------------------------------------------- |
| Account book          | Kontenbuch            | A collection of financial accounts, including business and personal books.                        |
| Account               | Konto                 | A financial account. Use Cashfolio-Konto for a sign-in identity.                                  |
| Debit / Credit        | Soll / Haben          | Accounting sides across all three countries. Neither side always means an increase or a decrease. |
| Transaction / Booking | Transaktion / Buchung | A transaction contains one or more bookings.                                                      |
| Reference currency    | Referenzwährung       | Keep the currency code unchanged.                                                                 |
| Security Search       | Wertpapiersuche       | Use Sicherheit for sign-in security.                                                              |

### Shared names

Open **Translations** inside the Name field in an account, category, group or
custom asset class editor. Select **Add Translation** and choose a language. The
required name is the fallback for any language without a translation. When your
language has a translation, it appears below the field. Use the trash button or
clear the text to remove a translation. Closing the popover keeps your draft.
Save or cancel all changes in the editor. Renaming or moving an entry keeps its
translations. Account and group editors omit unchanged translations on save so
an unrelated edit preserves another member's newer translations. Removing the
last translation sends an empty object. Editing follows the existing book
permissions. There is no automatic translation.

For example, add Spanish _Alquiler_ to _Miete_. A Spanish viewer sees _Alquiler_
in the ledger, pickers and reports. Both names find the same account in the
picker. A missing translation on a parent leaves that part of the path
unchanged. Resolve names by ID using the
[book name index](../src/shared/accounts/book-names.ts). Keep the original name
in the editor and use the viewer's display language for each path segment,
independently of Regional Format. Keep financial caches, links, account book
names, descriptions, booking notes and imported text unchanged.

### Asset class names

Use **Anlageklasse** for asset class, **Aktien** for Equities, **Verzinsliche
Anlagen** for Fixed Income and **Nicht klassifiziert** for Unclassified.
**Standardname** follows the viewer’s language. **Eigener Name** uses the shared
fallback and any manual translations.

For default names (`usesDefaultName: true`), keep the English seed name in
storage and resolve the display name from the viewer's catalog. A custom name
uses the viewer's manual `nameTranslations` entry when present and the stored
name otherwise. This also applies to renamed built-in classes, even when the
custom name matches the English seed. Map every built-in ID to a literal
`assetClasses:defaults` key in
[the name resolver](../src/shared/classification/asset-class-names.ts). Use
`assetClassDisplayNames` on the complete tree before filtering picker options.
Pass those labels to `classificationOptions` for paths. Use the catalog only for
nodes with `usesDefaultName`. Never copy a display qualifier into the editor.

A custom “Aktien” beside the default “Equities” stays “Aktien” if German is
enabled later. German viewers see the default as “Aktien (Equities)”. New
conflicts are rejected before display qualifiers are added. Preview and save
check the same enabled languages. Keep the stored name constraint too.

The [name change rules](../src/shared/classification/class-change.ts) preserve
the name mode and translations on a `keep` move. Send `rename` for a custom name
or a translation-only edit. For `restore` on a built-in class, omit the parent
to keep the current position, send a parent ID to move at the same time, or send
`null` to move to the top level. Both changes must pass validation together.
Restoring a default clears all custom translations when saved. See the
[save tests](../src/server/classifications.test.ts) and
[display tests](../src/shared/classification/asset-class-names.test.ts).

### Reports and History

Use **Gesamtergebnis** for Total Return, the amount made up of savings and gains
or losses. Use **Rendite** for the money-weighted percentage return,
**Nettovermögen** for Net Worth and **Mittelfluss** for Flow of Funds.

[Report labels](../src/shared/reporting/report-labels.ts) use the current
classification tree from the book provider, including siblings outside the
report. Translate after merging History batches. Keep the original scope IDs for
links, grouping, drilldowns and chart selections. A saved link follows the
current custom name or the restored default even for a past period. Identify
generated missing or multiple counterpart accounts by their full IDs so real
accounts with identical names keep their original text.

Carry diagnostic codes in return and gain/loss caches. Translate them in
tooltips, summaries and calculation views. Keep descriptions verbatim and use a
translated fallback only for an empty description. For example, a description
entered as “Capital movement” stays in English for every viewer.

## Ledger and transactions

The ledger and Transactions grids use ISO accounting days. The grid and booking
details format the same UTC day with Regional Format. Language selects the
labels, including validation and keyboard instructions. A German viewer with
English (Switzerland) formatting still enters `10.55`.

Use the virtual row flag for the balance carried forward. Translate an opening
balance adjustment only on a protected opening transaction with the generated
description prefix. Preserve the stored account name and any booking text.
Ordinary descriptions remain unchanged even when they match a system label. In
transaction account selectors, use the UI catalog for the generated root and
only explicit book translations for group and account names, including “Income”.

For expected transaction failures, throw `transactionError` with typed issues.
Supply a one-based booking position for a row error and an ISO day for a start
date violation. The dialog translates the validated issues and keeps the draft.
Simple entry shows a shared start-date error once. Split entry identifies each
affected booking. Statement imports map the first issue to a statement rejection
without exposing transaction-local booking numbers.

## Accounts and securities

In Accounts, resolve names against the full asset class tree before pruning
empty groups or building filters. The
[grid display helper](../src/components/account-management/grid/use-display-classes.ts)
provides the names for group headings, paths, tooltips and filter options. Use
IDs for selections and grouping. For example, switching to German changes
“Equities / My Shares” to “Aktien / My Shares” when the parent uses its default
name and the custom child has no German translation. The **Mixed Language Path**
story exercises this switch.

Keep the account book name used for deletion and the account editor’s CSV
configuration unchanged. In the deletion warning, place `<bookName/>` where the
emphasized name belongs. React renders the saved name as text, including any
angle brackets in it.

The [account issue codes](../src/shared/accounts/account-issues.ts) connect
validator results to localized messages. When a constraint needs different
wording for categories, map its code in
[`categoryIssues`](../src/shared/accounts/account-presentation.ts) and add a
literal translation key to the
[message table](../src/components/account-tree/account-constraint.ts). A start
date after the first non-opening booking carries the UTC accounting day
separately so Regional Format can control how it appears.

CSV column errors identify the field using an
[allowlisted mapping path](../src/shared/statement-import-csv-format/types.ts).
Translate the instruction around `{{path}}` and preserve paths such as
`mappings.date` and `mappings.amount.column` verbatim.

In Members, translate role badges and missing-name labels. Preserve a member’s
name even when it matches a role such as “Owner”. The server returns `null` for
a missing name so the UI can distinguish the two cases.

In Security Search, translate field labels and availability, including missing
values. Keep Marketstack data such as “Stock” and “United States” verbatim. Use
the history reason for messages and preserve the retry deadline. Range labels
can change, but the URL still uses `1M`, `6M`, `1Y` and `5Y`.

## Validation during onboarding

The form checks the trimmed name before sending it. The server checks the same
limit independently and returns `{ code: "accountBookNameTooLong", max: 255 }`
for an overlong name. The form uses the code to select the field and translated
message and inserts the supplied limit. Unknown failures show a safe localized
message. The onboarding browser test simulates a client with a higher limit by
extending the name in transit. It checks the actual TanStack Start response and
the translated field error.

## Statement import

Translate the instructions around the CSV format. Keep the copied JSON, mapping
keys, source headers and date patterns literal. The saved format controls how
Cashfolio reads a file. Regional Format controls how it displays dates and
amounts during review.

Keep [format issues](../src/shared/statement-import-csv-format/types.ts) and
[row issues](../src/routes/$accountBookId/$accountId/-statement-import/types.ts)
independent of language. Translate them at the field or upload alert. Use the
source row number and the configured header when relevant. Map parser errors to
known codes and keep raw diagnostics out of the alert. Use the row type to
identify the generated balance label. An imported description with the same text
stays unchanged.

## Shared controls

Use [DataGrid](../src/components/grid/data-grid.tsx) and
[LocalizedChart](../src/components/charts/localized-chart.tsx) for customer
screens. They supply the library translations. Pass translated page overrides
through `localeText` for grid prompts such as **Include Row**. AG Grid reads
these strings at creation, so changing language recreates the grid. Keep
persistent filter keys and chart presets independent of their labels.

**Regional Format** controls dates throughout a picker, including month and
weekday names, the first day of the week, range previews and accessible date
names. **Language** controls instructions and actions, including accessible
navigation labels. With English and German (Switzerland), the calendar starts on
Monday and shows **März 2026** alongside **Next Month**. Switching Language to
German changes the action to **Nächster Monat** and leaves the dates alone.

[UserLocaleProvider](../src/user-locale-context.tsx) applies the
[regional calendar defaults](../src/components/controls/regional-calendar.tsx)
in the app and Storybook.
[LocalizedControls](../src/components/controls/localized-controls.tsx)
translates the actions. For new pickers, follow the
[calendar formatting pattern](ui/copy-and-formatting.md#calendar-dates-and-temporal)
and test with different languages for the two settings. See **Components / Grid
/ Data Grid** and **Components / Controls / Period Filter** in Storybook.

For dynamic actions, pass user content as a named parameter. Translate the whole
accessible name, including the action. For example, a row named “Rent” gets
**More Actions for Rent** or **Weitere Aktionen für Rent**.

```tsx
const { t } = useTranslation("common");
return <ActionIcon aria-label={t("moreActionsFor", { name: rowLabel })} />;
```

## Save failures

Keep the outcome independent of the displayed message. For example, the
[book mutation boundary](server/account-mutations.md#concurrent-account-book-mutations)
rejects with `{ code: "account_book_busy" }` after rollback. The dialog offers
**Try Again** only for that outcome. A lost response asks the user to check the
saved data first. Refreshing choices preserves the draft. Keep resource codes
and retry intervals intact when handling request limits.

After a confirmed hierarchy change, retry only the metadata read. If the
recovery read fails, keep the saved state, block further edits and show a
refresh warning until the hierarchy is current again. A committed row move keeps
the dialog open for read-only recovery. Only an explicit `afterCommit` refresh
failure may announce a saved change. Dismissing a rejected or uncertain write
must not turn it into a success. The move dialog and drag preview share
[planner error translations](../src/components/hierarchy-organize/move-error.ts).
Reuse
[account constraints](../src/components/account-tree/account-constraint.ts) for
disabled action descriptions, tooltips and save feedback.

For new validation errors, follow the onboarding example above. Return a code
and safe parameters, then translate them at render time. The
[dialog adapter](../src/components/dialogs/mutation-message.ts) translates
account issue codes after category mapping. Transaction and statement rejection
dates must be valid UTC accounting days in `YYYY-MM-DD` format. Keep
[legacy decoding](../src/shared/resources/legacy-mutation-error.ts) separate
until older servers have drained. An unknown code must never fall back to
matching its message. Never render an arbitrary exception message.

A confirmed
[statement import](../src/routes/$accountBookId/$accountId/-statement-import/use-import-submission.ts)
requires one distinct nonempty transaction ID per submitted row. The destination
ledger loader performs the refresh. Keep the confirmed view mounted during a
background load, even when the previous period matches. Scope recovery to that
history entry, book, account and period. Keep the confirmation in memory only. A
full reload uses the server-rendered ledger, and leaving the entry clears
recovery even if the user later goes Forward. On success, expose the transaction
scroll target. On failure, retry only the ledger read. Keep the account book
shell mounted during the retry so an ongoing outage cannot hide the action. If
the confirmation is missing, malformed or replaced by an unrecognized error
(including a gateway timeout), keep the review visible and prevent resubmission
from that review. Check the ledger before starting a new import. History and
monthly charts retain resource code, status and retry interval for known limits
and revision changes. Translate them when rendering, with the report's generic
failure message as fallback.

## Add a message

1. Choose a stable key in the feature namespace. Reserve `common` for controls
   shared across features. Use literal keys so the extractor can find them.

   ```tsx
   const { t } = useTranslation("transactions");
   return t("bookingCount", { count });
   ```

2. Run `pnpm --filter cashfolio-app2 i18n:extract` from the repository root.
   Review the diff in [English](../src/locales/en.json),
   [German](../src/locales/de.json), and [Spanish](../src/locales/es.json). Fill
   in all three catalogs and commit them with the feature. Use complete messages
   and named parameters. Pass the numeric `count` for plural selection. For
   example, German uses `"{{count}} Buchung"` for `bookingCount_one` and
   `"{{count}} Buchungen"` for `bookingCount_other`.
3. Run `pnpm --filter cashfolio-app2 i18n:check`. CI checks for stale keys,
   missing translations and inconsistent parameters. The
   [catalog unit test](../src/i18n.test.ts) rejects blank strings in all
   catalogs and checks each plural form separately. Keep the same named
   parameters in corresponding forms. Add tests for the rendered message in all
   languages. Check accessible names and titles alongside visible text.

After a rebase, reconcile reviewed wording in all catalogs before extracting.
Extraction preserves values for existing keys and removes unused keys. Check
deletions carefully when renaming keys. Run extraction again to confirm there
are no further changes. Avoid `--sync-all`, which can clear translations.

## Rendering and fallback

The [invitation](../src/routes/invitation.tsx) and
[Cashfolio account deletion](../src/routes/user/delete.tsx) routes use the
customer language. Deletion conflicts return localized plain text with HTTP 409.
When sharing changes, direct users back to the preview to refresh it. Reloading
the conflict response can resubmit the deletion form. After deletion clears the
session, the confirmation follows the browser like other anonymous pages. Book
names and the submitted sharing details stay unchanged.
[Unexpected route errors](../src/components/navigation/route-error-page.tsx)
show a localized way back to the app without exposing the exception.

For bulk actions, pass the selected name, constraint and blocking name
separately. Translate the constraint once for both the tooltip and accessible
description. Names may contain punctuation or match translated labels.

[Each router](../src/router.tsx) creates its own
[i18next instance](../src/i18n.ts) and supplies it through `I18nextProvider`.
All three JSON catalogs ship in the server and browser bundles. TanStack
serializes the server's display language with the page. Its hydration hook
restores that language before the browser builds titles or renders React
components.

Missing or empty German messages fall back to English once i18next has tried the
available German forms. For example, if `bookingCount_one` is missing or empty,
i18next tries German `bookingCount_other` first. This produces the incorrect “1
Buchungen”. Only when both forms are unavailable does it use English “1
booking”. Check each plural form in every language.

Outside React, use the request's translator. For example, the
[User Settings title](../src/routes/user-settings.tsx) calls
`match.context.i18n.t("userSettings:heading")`. Keep translated strings out of
shared caches. Pass user content such as transaction descriptions as parameters
and let React escape the result.
