# Multilingual UI implementation and rollout plan

People who struggle with English should be able to set up a book, record a
transaction, recover from an error and understand a report in their language.
Changing language should leave their financial data and regional format intact.

**German is the first additional language.** The pilot will use one German
translation for people in Germany, Austria and Switzerland (DACH).

**Existing users keep English at launch.** They can opt into German in User
Settings. New users start with their browser's preferred supported language.
Both groups can override the language without changing Regional Format.

**The first release covers customer screens and authentication.** Include
Logto-hosted sign-in, sign-up and Account Center. Admin screens stay in English.
Visiting them must leave the user's language preference intact.

**Use react-i18next for the Cashfolio UI.** Cashfolio resolves the display
language. i18next supplies translations and the English fallback. Logto manages
the text on its hosted screens.

## Latin American Spanish

The second translation uses one `es` catalog, with
[regional formats and a financial glossary](translations.md#spanish-regional-formats).
It follows the customer coverage described below. The rollout tables describe
the original German pilot. Use the
[current language flags](deployment.md#display-language) and
[staging checks](testing.md#hosted-authentication-on-staging) for Spanish.
Production activation is a separate release step.

## Scope

- Let each user choose a display language independently of Regional Format. Keep
  existing links and return destinations working.
- Translate complete customer workflows, including validation, status messages,
  keyboard instructions, accessible names, page titles and third-party controls.
- Show default asset class names in each viewer's language in new and existing
  books. A custom name is shared by everyone who uses the book.
- Give contributors a way to extract, review and test translations with each
  feature. Keep English available throughout the migration.
- Release one additional language at a time. Verify the experience from sign-in
  through reporting before offering it broadly.

## Proposed experience

Imagine someone opening a shared book with German selected and Regional Format
set to English (Switzerland). The navigation and column headings appear in
German. Amounts and date inputs still follow `en-CH`. A transaction description
entered as “Rent” stays “Rent” for everyone.

| Situation                                                               | Display language                         | Regional format |
| ----------------------------------------------------------------------- | ---------------------------------------- | --------------- |
| Existing user at launch, German browser, saved Swiss format             | English                                  | `de-CH`         |
| New user, browser prefers `fr-CH, de;q=0.8`, English and German enabled | German                                   | `fr-CH`         |
| Same new user explicitly chooses English                                | English                                  | `fr-CH`         |
| User chooses German and changes only the format to `en-CH`              | German                                   | `en-CH`         |
| German temporarily disabled                                             | English, with the German choice retained | `en-CH`         |

### Resolve the two preferences independently

Keep [the existing regional format](../src/user-locale.ts) and its `en-US`
fallback. Add a nullable language preference on the app's User record. Offer
“Use Browser Language” and the enabled languages under their own names, such as
“Deutsch” and “English”. Make the choice reachable before a user has to name
their first book.

For automatic selection, match browser preferences in priority order against
enabled UI languages. Ignore entries with zero quality. Fall back to English.
Treat a saved but unavailable language as English until it returns. Deriving
language from the resolved regional format would miss the German preference in
the French (Switzerland) example.

Resolve the language once per request, including anonymous pages. Pass it to the
[root document](../src/routes/__root.tsx), page titles and the browser's first
render. Keep translation state isolated between requests. After a successful
settings save, refresh active and preloaded views, including grids and charts. A
failed save keeps the previous language and lets the user retry.

### Draw the boundary at the displayed text

- **Translate at display time.** Use stable IDs for built-in concepts such as
  “Unclassified” and “Opening Balance”. Keep calculations and shared caches
  independent of the viewer. Format dates and amounts using Regional Format.
- **Translate editable defaults until someone renames them.** The creator's
  language does not set the language of the book. Moving or reordering a class,
  adding children and assigning accounts leave its name preference intact.
- **Preserve book content.** Keep account names, descriptions, imported text and
  user-created or renamed classifications verbatim. Each custom name has one
  value across all languages.
- **Preserve machine-readable values.** Keep URLs, enums, currency codes,
  symbols, CSV contracts and confirmation values stable. Translate the
  surrounding instructions.
- **Preserve error behavior.** Send a stable code and safe parameters for
  expected failures. Translate at the UI boundary. An unknown failure gets a
  safe message in the active language. Keep technical diagnostics out of the UI.

### How asset class names work in a shared book

Two collaborators can select the same class by different names. Renaming a
default changes it for everyone. **Restore Default Name** lets each viewer see
the translated name again. The class stays in place unless the user also chooses
another parent.

| Action in the book                | English viewer        | German viewer         |
| --------------------------------- | --------------------- | --------------------- |
| Start with the default            | Equities              | Aktien                |
| Add a custom child                | Equities / My Shares  | Aktien / My Shares    |
| Rename the parent to “Portfolio”  | Portfolio / My Shares | Portfolio / My Shares |
| Restore the parent's default name | Equities / My Shares  | Aktien / My Shares    |

Sibling names must stay distinct in every enabled language. With German enabled,
someone using English cannot add “Aktien” alongside the default “Equities”. The
message explains that “Equities” already appears as “Aktien” in German. The same
name is fine under a different parent.

## Work packages for stacked PRs

Packages 1–5b cover the foundation, authentication, onboarding, shared controls,
asset class names, book settings, accounts and securities. Packages 5c–6 cover
the ledger, transactions, statement import, reports and History. Continue with
step 7 to close coverage gaps and prepare for release.

### 1. Set up react-i18next

**Depends on this plan.** Translate the User Settings heading and a message with
a count. Exercise both languages in tests and Storybook while production stays
in English.

- Use [useTranslation](https://www.i18next.com/react/latest/usetranslation-hook)
  with stable keys. Group related messages in a namespace per feature and
  reserve a shared namespace for common controls. Commit English and German JSON
  files together. Use whole sentences, named parameters and plural forms.
- Follow the
  [react-i18next server rendering guidance](https://www.i18next.com/react/latest/ssr).
  Create an i18next instance per TanStack Start request and pass it through
  `I18nextProvider`. Initialize the browser with the same language and the
  page's resources, including the English fallback, before hydration. Pass the
  request's translator to non-React callers such as page title builders.
- Add a Storybook language control alongside Regional Format. Document how to
  add messages and run
  [key extraction](https://www.i18next.com/how-to/extracting-translations)
  through pnpm. Start with `i18next-cli`. Keep reviewed translations intact when
  extracting keys after a rebase.
- **Verify** singular and plural messages, missing-key fallback to English and
  matching server and browser output. Check that running extraction twice
  produces no further changes. Have CI catch stale resources and mismatched
  parameters, and verify that the production build includes the required files.

### 2. Resolve language and control availability

**Depends on 1.** Add the nullable preference and a server-controlled list of
enabled languages. Wire preview, staging and production separately. Default to
English only. Use the same list for automatic detection and manual choices.

- Extend [user profile handling](../src/server/user-profile.ts) and the route
  loaders. Keep the preference local to Cashfolio. Preserve it when older
  clients omit the field. Validate before writing profile changes.
- Initialize existing users to English and set the database default for the
  language column to `en`.
  [Fly runs migrations](deployment.md#fly-release-migrations) before replacing
  the old app, whose [signup callback](../src/auth/subject-revocation.server.ts)
  omits the column. Keep that default for omitted values. Write `NULL`
  explicitly for new users from launch onward and when someone selects “Use
  Browser Language”. Preserve saved choices on subsequent sign-ins.
- **Verify** the migration starting with an existing user. After migration,
  simulate the old app inserting a user with only `id` and `externalId`, then
  sign up through the new app before launch. All three should retain `en` and
  see English in a German browser after launch. A post-launch signup should
  store `NULL` and see German in that browser. Test opting in and signing back
  in without changing the regional format.
- **Verify** that `de-DE`, `de-AT` and `de-CH` all select the same `de` catalog
  when German is enabled. With no saved regional format, each should retain its
  own date and number conventions.
- **Verify** the scenario table, an anonymous 404, concurrent requests in
  different languages, and matching initial HTML, document language, titles and
  hydrated UI. Check that disabling German leaves saved choices intact.

### 3. Deliver the authentication and onboarding pilot

**Depends on 2.** Split the pilot into two PRs. Both must pass before the pilot
is complete.

#### 3a. Authentication

Before sign-in, Cashfolio may only know the browser's language. Use the enabled
language that best matches it, with English as the fallback. After sign-in,
apply the user's saved preference. For example, an existing user with a German
browser may see German at sign-in and English in their book and security
settings. After sign-out, the next sign-in follows the browser again.

- Pass the browser match from the shared
  [sign-in and sign-up entry point](../src/auth/logto.server.ts) through Logto's
  [`ui_locales` parameter](https://docs.logto.io/end-user-flows/authentication-parameters/ui-locales).
  Request `de en` for German and `en` for English. Translate Cashfolio's own
  authentication errors, including the prompt to restart an expired sign-in.
- Keep the display language preference in Cashfolio. Pass the resolved customer
  language as `ui_locales` on every
  [Logto Account Center link](https://docs.logto.io/end-user-flows/account-settings/by-account-center-ui#supported-url-parameters).
  **Sign-In & Security** should follow the same choice from a book and from
  English-only Admin. Use the same fallback order as sign-in, including during
  rollback.
- Check the
  [Logto language settings](https://docs.logto.io/customization/localized-languages)
  for each environment. Document the configuration, custom text and any
  verification or recovery messages used by the enabled sign-in methods.
- **Verify** redirect language, callback failures and sign-out in the
  [standalone authentication tests](testing.md#deployment-build-smoke-test).
  These use a local provider. For the staging check in package 7, document how
  to walk through the actual hosted flow in both languages, including sign-up, a
  failed attempt and recovery. Confirm the app applies the correct language on
  return for both new and existing users. Check Account Center from both menus
  with a saved language that differs from the browser.

#### 3b. Customer onboarding

Connect the language selector to User Settings and first book creation.
Translate the shell, book switcher and navigation. Include empty states, save
failures, field errors and return links.

- Establish one German glossary for the DACH region. Review terms such as
  account, account book, debit and credit for clarity across all three
  countries. Record the spelling convention and any regional differences that
  affect understanding.
- Use one validation failure to prove that a code and parameters survive the
  server function transport. Follow the
  [module boundaries](module-boundaries.md) for shared contracts and
  presentation.
- When saving only the language, leave `User.locale` untouched. The format shown
  in User Settings can come from the browser even when the user has never saved
  a regional format.
- **Verify** with `User.locale = NULL` and German selected. In a `fr-CH`
  browser, change only the language to English. Confirm that `User.locale`
  remains `NULL`. Sign in as the same user in a `de-AT` browser and check that
  the UI stays in English while dates and numbers follow `de-AT`.
- **Verify** in preview that a new user can choose German, correct a rejected
  field, create a book, reload and switch back to English. Check that changing
  language alone preserves number parsing and the chosen regional format. The
  [onboarding test](../e2e/tests/onboarding-language.spec.ts) checks both
  displayed and stored names before and after renaming, restoring and switching
  languages.

### 4. Complete shared controls and failure handling

**Depends on 3a and 3b.** Cover
[DataGrid defaults](../src/components/grid/grid-locale.ts) and page overrides,
Mantine calendars, chart controls, dialogs, notifications and reusable actions.
Give feature owners examples for dynamic labels and expected errors.

- Replace
  [the busy-message comparison](../src/shared/resources/mutation-errors.ts) with
  a stable signal. Preserve existing resource error codes and retry behavior.
  Account for older responses during deployment.
- **Verify** grid filters and keyboard prompts after a language switch. Test
  both a busy book where nothing was saved and a lost response where the user
  must check before resubmitting. Neither outcome may depend on translated text.

### 5. Translate asset classes and daily workflows

#### 5a. Translate default asset class names

**Depends on 4.** Split this work into two PRs. Keep the database changes
compatible with the current app, then deliver the editor and translated names
together.

**First PR — distinguish default and custom names.** Keep the stored English
names for defaults and record explicitly whether each node uses its default
name. Use the
[stable asset class IDs](../src/shared/classification/asset-class.ts) to
identify which nodes can be restored.

- Update
  [book initialization](../prisma/migrations/20261101120000_hierarchical_default_asset_classes/migration.sql)
  through a new migration. For existing books, mark a name as default only when
  both its built-in ID and its original English name match exactly. This
  one-time rule includes names changed back to their original spelling. Preserve
  all other names, IDs, assignments, hierarchy and order. Leave
  [older books with eight roots](database.md) intact and never recreate deleted
  nodes.
- Distinguish keeping, renaming and restoring a name in
  [classification writes](../src/server/classifications.ts). A rename sets a
  shared custom name even if it matches a catalog entry. Only an explicit
  restore clears that choice. Carry the distinction through reads, Organize
  snapshots and shared caches. Reject stale
  [period cache entries](../src/server/period/cache/period-base-data-cache-validation.ts)
  that lack the new field. Update [the database notes](database.md).
- **Verify** new, legacy and customized books. A user-created “Equities” under a
  different parent must stay custom. During deployment, check that books created
  by the old app get defaults and that its renames remain custom. Moving a node
  must preserve its name choice. Renaming or restoring it must refresh cached
  data.

**Second PR — show and edit the names.** Map all 24 default IDs to literal
i18next keys in the [translation catalogs](translations.md#add-a-message). Check
coverage for every supported language in CI. Adding a language or improving a
translation should require no book updates.

- Translate the full asset class settings workflow, including validation,
  confirmations, server errors and stories. Resolve each path segment using the
  custom name when set, otherwise the viewer's translation with English
  fallback. Reuse these labels in the settings tree, Organize, selectors, search
  and accessible names. Update the
  [German glossary and translation guidance](translations.md#german-glossary).
- Offer **Default Name** and **Custom Name** for built-in classes. Explain that
  a custom name applies to everyone, even when it matches the translation. For
  renamed defaults, offer **Restore Default Name**. Restoring keeps the current
  position unless the user also changes the parent. Validate and save both
  changes together. Never submit a translated label for a move alone.
- **Prevent new conflicts.** Keep the database constraint on stored names. On
  create, rename, move or restore, compare sibling names case-insensitively in
  every enabled language before adding any display qualifiers. Reject a change
  that introduces a duplicate in any one language. Use the same rule in the
  preview and on the server. Explain the conflicting name and language in the
  user's display language.
- **Handle existing conflicts.** A migration, a new translation or enabling a
  language can reveal a conflict. Preserve custom names and qualify the default
  only in the affected language, for example “Aktien (Equities)” beside a custom
  “Aktien”. Resolve qualifiers against the full set of siblings before any view
  filters its options. Ensure the result is unique even if that qualifier is
  taken. Allow unrelated edits and reordering.
- **Verify** that both preview and server reject the “Aktien” example above for
  an English user when German is enabled. With German disabled, allow it.
  Re-enable German and check that both classes are distinguishable without
  changing stored names. Cover rename, move and restore as well as creation.
- **Verify** the German replacement picker when deleting the custom “Aktien”.
  The picker must exclude the class being deleted and keep “Aktien (Equities)”
  as both the visible label and the accessible name of the default option.
- **Verify** the shared book example above. Extend the onboarding test to see
  German defaults after creation, then English defaults after switching
  languages. Retain the storage checks. Test a missing translation, a reorder
  and a parent change without a rename.

#### 5b–5d. Migrate daily workflows

**Depends on 5a.** Each slice owns its server errors, help text, destructive
confirmations, stories and tests. Reuse the same asset class labels and paths
wherever a class appears.

| Slice | Scope                                                | Acceptance check in both languages                                                                                      |
| ----- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 5b    | Remaining book settings, accounts and securities     | Rename an account, search for a security and switch languages with a mixed default and custom path in the account grid. |
| 5c    | Ledger, transactions, simple editor and bulk actions | Enter a decimal amount, correct an invalid transaction, save and reopen it with the same amount.                        |
| 5d    | Statement import, review and shared split editor     | Diagnose an invalid row, then import a valid file without changing its format or descriptions.                          |

Step 5d owns Statement Import Settings inside the account editor, the ledger’s
import action and the shared split transaction editor. Reuse the same editor
translations in 5c. Step 5b covers the rest of the account editor. See
[statement import translations](translations.md#statement-import).

The [5b translation guide](translations.md#accounts-and-securities) covers mixed
account paths and Marketstack values. Step 5b includes security price history
and uses the [report translations](translations.md#reports-and-history) from
step 6 for account performance, the Return Calculation drawer and diagnostics.

### 6. Translate reports and History

**Depends on 5a.** Cover overview, breakdowns, History, returns, gain/loss
explanations, charts and tooltips. Reuse the same asset class labels as 5a.
Audit server-generated labels and cached diagnostic messages in
[returns](../src/server/accounts/returns/return-cache.server.ts) and
[gain/loss](../src/server/accounts/gain-loss/cache-data.ts). Version or safely
reject incompatible cache entries if their shape changes.

- Pass IDs and name metadata through shared caches. Resolve
  [History paths](../src/server/period/history/period-history-point-context.server.ts)
  and
  [gain/loss explanations](../src/server/period/breakdown/period-gain-loss-attribution.ts)
  for the viewer. Keep History links and grouping independent of display text.
- **Verify** with two viewers of the same book. Warm the cache in English, then
  load in German. System labels and default path segments should change while
  balances, totals, group IDs and custom names stay identical. Rename and
  restore a default, then reopen an existing History link for a past period.
  Check both viewers with a cold cache and inspect long labels on narrow
  screens.

### 7. Close coverage gaps and release

**Depends on 5a–5d and 6.** Audit remaining customer routes, error pages and
library defaults. Have a fluent reviewer check authentication, transactions,
warnings, all 24 default asset class names and report terminology in context.

- Run the
  [hosted authentication checks](testing.md#hosted-authentication-on-staging)
  from 3a on staging before launch. Confirm that switching from a German
  customer screen to an English admin screen and back restores German, including
  shared controls and page titles.
- **Verify** the release criteria below. Record the tested revision, preview
  links, CI results, unresolved exceptions and rollback rehearsal in the PR.
  Keep production activation a separate, deliberate release step.

#### Release evidence

Use the same revision for the final checks. Record the commit, build, preview
and staging links in the PR. Mark any missing evidence as pending.

| Check                 | Evidence to record                                                                                                                                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Customer screens      | [Invitation, deletion and Admin round trip](../e2e/tests/customer-language.spec.ts), including document titles and the shared user menu. Check deletion warnings with one and several viewers in Storybook.                          |
| Failure handling      | Check the localized 404 and unexpected route error. Try an expired invitation and a disabled bulk action. Compare the tooltip with the accessible description.                                                                       |
| Language review       | Review the [glossary](translations.md#german-glossary), all 24 defaults, transactions, warnings, reports and hosted messages with a fluent speaker. Check narrow layouts and German with `en-CH` formatting.                         |
| Hosted authentication | Follow the [staging walkthrough](testing.md#hosted-authentication-on-staging) in both languages. Verify a new signup, an existing user with a different preference, verification and recovery emails, and production tenant support. |
| Rollback              | Rehearse [disabling and restoring German](#rollout-and-rollback) on staging. Record the saved preference, default and custom class names, and sign-in results at each step.                                                          |

The [deployment flags](deployment.md#display-language) apply on redeploy.
Changing the signup flag affects only new users. Use a fresh identity for the
browser language check. An existing English preference should stay English.

## Rollout and rollback

| Stage      | Who can use the language                               | Evidence to advance                                                                                                |
| ---------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Foundation | Storybook and automated tests                          | Packages 1–2 pass with production restricted to English.                                                           |
| Pilot      | Reviewers on a PR preview                              | Packages 3–4 work end to end. Reviewers can find the language selector and recover from errors.                    |
| Staging    | Testers using representative books                     | Packages 5–7 pass. Review the glossary, layouts, accessibility and sign-in path. Rehearse disabling the language.  |
| Production | Existing users opt in. New users follow their browser. | Enable German and automatic selection for new users together. Check both groups, then monitor errors and feedback. |

Before release, require complete translations for the agreed scope and a review
for hardcoded English that extraction cannot detect. Keep existing English tests
deterministic. Add focused second-language E2E coverage for onboarding, asset
class rename and restore, transaction entry and reporting. Check German with
`en-CH` formatting, long labels, screen reader names and missing catalog
recovery.

If a translation obscures a financial action, saving fails, or pages render
inconsistently, remove that language from the enabled list and redeploy if
needed. Verify English on a fresh request, after reload and through a new hosted
sign-in. Restore the previous Logto settings if needed. Preserve saved
preferences, book data and the additive schema. Confirm that defaults fall back
to English and custom names stay intact. After the fix, re-enable the language
on staging and verify that defaults translate again without rewriting any book
before restoring production access.

For later changes, review new messages and glossary changes alongside each
feature. Block missing translations for released languages in CI. Repeat the
pilot and release checks for each new language.

## Handoff between threads

1. Name the package, parent PR and parent revision in the new thread. Fetch
   `origin` and check the
   [branch workflow](../../../CONTRIBUTING.md#feature-branch-workflow). Build
   the stack on fresh `origin/main`. While a parent is open, include its commits
   and target its branch so reviewers see only the child's work.
2. Include the package's acceptance evidence and any remaining gaps in its PR.
   Follow the
   [verification policy](../../../CONTRIBUTING.md#verification-policy). Update
   stories and relevant docs. Regenerate catalogs after upstream changes.
3. Land parents first. After a squash merge, replay only the child's commits
   onto freshly fetched main, retarget the PR and check the diff. Preserve
   individual commits and use `--force-with-lease` for rewritten branches.
   Refresh dependent PRs in order and check CI for each final revision.
