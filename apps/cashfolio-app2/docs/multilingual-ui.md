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
Logto-hosted sign-in and sign-up. Admin screens stay in English. Visiting them
must leave the user's language preference intact.

**Use react-i18next for the Cashfolio UI.** Cashfolio resolves the display
language. i18next supplies translations and the English fallback. Logto manages
the text on its hosted screens.

## Scope

- Let each user choose a display language independently of Regional Format. Keep
  existing links and return destinations working.
- Translate complete customer workflows, including validation, status messages,
  keyboard instructions, accessible names, page titles and third-party controls.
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
- **Preserve book content.** Keep account names, descriptions, imported text and
  classifications verbatim. Leave existing books unchanged.
- **Always initialize asset class names in English.** Keep the current
  [default asset classes](../prisma/migrations/20261101120000_hierarchical_default_asset_classes/migration.sql)
  for every new book, regardless of the creator's language. Translate the
  surrounding controls. All collaborators see the same editable names, including
  any changes made in the book.
- **Preserve machine-readable values.** Keep URLs, enums, currency codes,
  symbols, CSV contracts and confirmation values stable. Translate the
  surrounding instructions.
- **Preserve error behavior.** Send a stable code and safe parameters for
  expected failures. Translate at the UI boundary. An unknown failure gets a
  safe message in the active language. Keep technical diagnostics out of the UI.

## Work packages for stacked PRs

Start with this documentation PR. Each numbered package is a proposed handoff to
one thread. Follow the order below for a single stack. The dependencies show
which packages can also proceed independently once their parents exist. Split a
large package by complete workflow and record the next boundary in the PR
description.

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
browser may see German at sign-in and English in their book.

- Extend the shared
  [sign-in and sign-up entry point](../src/auth/logto.server.ts). Check how the
  installed SDK passes Logto's
  [`ui_locales` parameter](https://docs.logto.io/end-user-flows/authentication-parameters/ui-locales).
  Request `de en` for German and `en` for English. Translate Cashfolio's own
  authentication errors, including the prompt to restart an expired sign-in.
- Check the
  [Logto language settings](https://docs.logto.io/customization/localized-languages)
  for each environment. Document the configuration, custom text and any
  verification or recovery messages used by the enabled sign-in methods.
- **Verify** redirect language, callback failures and sign-out in the
  [standalone authentication tests](testing.md#deployment-build-smoke-test).
  These use a local provider. For the staging check in package 7, document how
  to walk through the actual hosted flow in both languages, including sign-up, a
  failed attempt and recovery. Confirm the app applies the correct language on
  return for both new and existing users.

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
  language alone preserves number parsing and the chosen regional format.
  Confirm that the book created in German starts with “Equities” and “Fixed
  Income” and that both names stay the same after switching languages.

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

### 5. Migrate daily workflows

**Depends on 4.** Take the following slices in order if they share a stack. Each
can have its own thread and PR. Own the associated server errors, help text,
destructive confirmations, stories and tests in the same slice.

| Slice | Scope                                                   | Acceptance check in both languages                                                                                      |
| ----- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 5a    | Book settings, accounts, classifications and securities | Rename an account, search for a security and verify that renaming “Equities” to “My Shares” survives a language switch. |
| 5b    | Ledger, transactions, editor and bulk actions           | Enter a decimal amount, correct an invalid transaction, save and reopen it with the same amount.                        |
| 5c    | Statement import and review                             | Diagnose an invalid row, then import a valid file without changing its format or descriptions.                          |

### 6. Translate reports and History

**Depends on 4.** Cover overview, breakdowns, History, returns, gain/loss
explanations, charts and tooltips. Coordinate shared terminology with 5a. Audit
server-generated labels and cached diagnostic messages in
[returns](../src/server/accounts/returns/return-cache.server.ts) and
[gain/loss](../src/server/accounts/gain-loss/cache-data.ts). Version or safely
reject incompatible cache entries if their shape changes.

- **Verify** with two viewers of the same book. Warm the cache in English, then
  load in German. System labels should change while balances, totals, group IDs
  and user names stay identical. Repeat with a cold cache and inspect long
  labels on narrow screens.

### 7. Close coverage gaps and release

**Depends on 5a–5c and 6.** Audit remaining customer routes, error pages and
library defaults. Have a fluent reviewer check authentication, transactions,
warnings and report terminology in context.

- Run the hosted authentication checks from 3a on staging before launch. Confirm
  that switching from a German customer screen to an English admin screen and
  back restores German, including shared controls and page titles.
- **Verify** the release criteria below. Record the tested revision, preview
  links, CI results, unresolved exceptions and rollback rehearsal in the PR.
  Keep production activation a separate, deliberate release step.

## Rollout and rollback

| Stage      | Who can use the language                               | Evidence to advance                                                                                                |
| ---------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Foundation | Storybook and automated tests                          | Packages 1–2 pass with production restricted to English.                                                           |
| Pilot      | Reviewers on a PR preview                              | Packages 3–4 work end to end. Reviewers can find the language selector and recover from errors.                    |
| Staging    | Testers using representative books                     | Packages 5–7 pass. Review the glossary, layouts, accessibility and sign-in path. Rehearse disabling the language.  |
| Production | Existing users opt in. New users follow their browser. | Enable German and automatic selection for new users together. Check both groups, then monitor errors and feedback. |

Before release, require complete translations for the agreed scope and a review
for hardcoded English that extraction cannot detect. Keep existing English tests
deterministic. Add focused second-language E2E coverage for onboarding,
transaction entry and reporting. Check German with `en-CH` formatting, long
labels, screen reader names and missing catalog recovery.

If a translation obscures a financial action, saving fails, or pages render
inconsistently, remove that language from the enabled list and redeploy if
needed. Verify English on a fresh request, after reload and through a new hosted
sign-in. Restore the previous Logto settings if needed. Preserve saved
preferences, book data and the additive schema. Fix and retest on staging before
restoring access.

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
