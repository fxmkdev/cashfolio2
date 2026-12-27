BEGIN;

-- Match the book-first lock order of withAccountBookMutation. The backfill
-- takes book row locks through the period revision trigger. Also let in-flight
-- book creation finish seeding before we switch to the new seed function.
LOCK TABLE "AccountBook" IN EXCLUSIVE MODE;

ALTER TABLE "ClassificationNode"
  ADD COLUMN "usesDefaultName" BOOLEAN NOT NULL DEFAULT FALSE;

-- Only this backfill infers intent from text. Never seed missing nodes or
-- change a book's hierarchy, order or assignments.
UPDATE "ClassificationNode" AS node
SET "usesDefaultName" = TRUE
FROM (VALUES
  ('CASH_AND_CASH_EQUIVALENTS', 'Cash & Cash Equivalents'),
  ('EQUITIES', 'Equities'),
  ('FIXED_INCOME', 'Fixed Income'),
  ('REAL_ESTATE', 'Real Estate'),
  ('COMMODITIES_AND_PRECIOUS_METALS', 'Commodities & Precious Metals'),
  ('DIGITAL_ASSETS', 'Digital Assets'),
  ('ALTERNATIVE_INVESTMENTS', 'Alternative Investments'),
  ('MULTI_ASSET_INVESTMENTS', 'Multi-Asset Investments'),
  ('OTHER_ASSETS', 'Other Assets'),
  ('BANK_DEPOSITS', 'Bank Deposits'),
  ('PHYSICAL_CASH', 'Physical Cash'),
  ('MONEY_MARKET_INVESTMENTS', 'Money Market Investments'),
  ('LISTED_EQUITIES', 'Listed Equities'),
  ('PRIVATE_EQUITY', 'Private Equity'),
  ('GOVERNMENT_BONDS', 'Government Bonds'),
  ('CORPORATE_BONDS', 'Corporate Bonds'),
  ('DIRECT_PROPERTY', 'Direct Property'),
  ('REAL_ESTATE_FUNDS', 'Real Estate Funds'),
  ('PRECIOUS_METALS', 'Precious Metals'),
  ('OTHER_COMMODITIES', 'Other Commodities'),
  ('CRYPTOCURRENCIES', 'Cryptocurrencies'),
  ('OTHER_DIGITAL_ASSETS', 'Other Digital Assets'),
  ('HEDGE_FUNDS', 'Hedge Funds'),
  ('STRUCTURED_PRODUCTS', 'Structured Products')
) AS defaults(id, name)
WHERE node."schemeId" = 'assetClass'
  AND node.id = defaults.id AND node.name = defaults.name;

-- Old servers write the name on moves too. Only an actual rename of a
-- default should clear the flag. Restores start from a custom name.
CREATE FUNCTION "mark_renamed_asset_class_custom"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."usesDefaultName" := FALSE;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "ClassificationNode_legacy_rename"
BEFORE UPDATE OF "name" ON "ClassificationNode"
FOR EACH ROW WHEN (OLD."usesDefaultName" AND OLD.name IS DISTINCT FROM NEW.name)
EXECUTE FUNCTION "mark_renamed_asset_class_custom"();

-- Keep the trigger and grants used by both versions of the app.
CREATE OR REPLACE FUNCTION "seed_asset_class_scheme"(book_id TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "ClassificationScheme" ("id", "accountBookId", "name") VALUES ('assetClass', book_id, 'Asset Class');
  INSERT INTO "ClassificationNode" ("id", "schemeId", "accountBookId", "name", "usesDefaultName", "parentId", "sortOrder")
  SELECT id, 'assetClass', book_id, name, TRUE, NULL, sort_order FROM (VALUES
    ('CASH_AND_CASH_EQUIVALENTS', 'Cash & Cash Equivalents', 0),
    ('EQUITIES', 'Equities', 1),
    ('FIXED_INCOME', 'Fixed Income', 2),
    ('REAL_ESTATE', 'Real Estate', 3),
    ('COMMODITIES_AND_PRECIOUS_METALS', 'Commodities & Precious Metals', 4),
    ('DIGITAL_ASSETS', 'Digital Assets', 5),
    ('ALTERNATIVE_INVESTMENTS', 'Alternative Investments', 6),
    ('MULTI_ASSET_INVESTMENTS', 'Multi-Asset Investments', 7),
    ('OTHER_ASSETS', 'Other Assets', 8)
  ) AS defaults(id, name, sort_order);
  INSERT INTO "ClassificationNode" ("id", "schemeId", "accountBookId", "name", "usesDefaultName", "parentId", "sortOrder")
  SELECT id, 'assetClass', book_id, name, TRUE, parent_id, sort_order FROM (VALUES
    ('BANK_DEPOSITS', 'Bank Deposits', 'CASH_AND_CASH_EQUIVALENTS', 0),
    ('PHYSICAL_CASH', 'Physical Cash', 'CASH_AND_CASH_EQUIVALENTS', 1),
    ('MONEY_MARKET_INVESTMENTS', 'Money Market Investments', 'CASH_AND_CASH_EQUIVALENTS', 2),
    ('LISTED_EQUITIES', 'Listed Equities', 'EQUITIES', 0),
    ('PRIVATE_EQUITY', 'Private Equity', 'EQUITIES', 1),
    ('GOVERNMENT_BONDS', 'Government Bonds', 'FIXED_INCOME', 0),
    ('CORPORATE_BONDS', 'Corporate Bonds', 'FIXED_INCOME', 1),
    ('DIRECT_PROPERTY', 'Direct Property', 'REAL_ESTATE', 0),
    ('REAL_ESTATE_FUNDS', 'Real Estate Funds', 'REAL_ESTATE', 1),
    ('PRECIOUS_METALS', 'Precious Metals', 'COMMODITIES_AND_PRECIOUS_METALS', 0),
    ('OTHER_COMMODITIES', 'Other Commodities', 'COMMODITIES_AND_PRECIOUS_METALS', 1),
    ('CRYPTOCURRENCIES', 'Cryptocurrencies', 'DIGITAL_ASSETS', 0),
    ('OTHER_DIGITAL_ASSETS', 'Other Digital Assets', 'DIGITAL_ASSETS', 1),
    ('HEDGE_FUNDS', 'Hedge Funds', 'ALTERNATIVE_INVESTMENTS', 0),
    ('STRUCTURED_PRODUCTS', 'Structured Products', 'ALTERNATIVE_INVESTMENTS', 1)
  ) AS defaults(id, name, parent_id, sort_order);
END;
$$;

COMMIT;
