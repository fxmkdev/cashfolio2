BEGIN;

-- Account updates advance the book's cache revision. Lock books first, in
-- the same order as application writers, before taking the account lock.
LOCK TABLE "AccountBook" IN EXCLUSIVE MODE;
-- Block concurrent writes but allow reads until the final ALTER TABLE.
LOCK TABLE "Account" IN SHARE ROW EXCLUSIVE MODE;

-- Category bookings carry their own units, independently of the category.
UPDATE "Account"
SET "unit" = NULL, "currency" = NULL, "cryptocurrency" = NULL,
    "symbol" = NULL, "tradeCurrency" = NULL
WHERE "type" = 'EQUITY' AND "equityAccountSubtype" IN ('INCOME', 'EXPENSE')
  AND num_nonnulls("unit", "currency", "cryptocurrency", "symbol", "tradeCurrency") > 0;

ALTER TABLE "Account" ADD CONSTRAINT "Account_category_unitless_check"
  CHECK (
    "type" <> 'EQUITY' OR "equityAccountSubtype" NOT IN ('INCOME', 'EXPENSE')
    OR num_nonnulls("unit", "currency", "cryptocurrency", "symbol", "tradeCurrency") = 0
  );

COMMIT;
