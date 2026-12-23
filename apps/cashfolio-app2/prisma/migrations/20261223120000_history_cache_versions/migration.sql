BEGIN;

ALTER TABLE "public"."AccountBook"
ADD COLUMN "historyCacheVersions" JSONB NOT NULL DEFAULT '{}';

-- Preserve the existing statement triggers and their transition tables.
-- A version applies from its UTC month through the next boundary (exclusive).
-- The base covers everything before the first boundary. Structural changes
-- and explicit revision bumps must also retire every older History key.
CREATE OR REPLACE FUNCTION "public"."advance_period_cache_revision_for_settings"()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."referenceCurrency" IS DISTINCT FROM OLD."referenceCurrency"
    OR NEW."startDate" IS DISTINCT FROM OLD."startDate" THEN
    NEW."periodCacheRevision" := gen_random_uuid();
  END IF;
  IF NEW."periodCacheRevision" IS DISTINCT FROM OLD."periodCacheRevision"
    AND NEW."historyCacheVersions"->>'revision' IS DISTINCT FROM NEW."periodCacheRevision"::text THEN
    NEW."historyCacheVersions" := '{}';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION "public"."advance_history_cache_revision"(
  book_id TEXT, changed_date TIMESTAMP, transactions TEXT[]
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  versions JSONB;
  previous_revision UUID;
  revision UUID := gen_random_uuid();
  earliest TIMESTAMP;
  cutoff TEXT;
BEGIN
  -- Serialize writers before reading surviving legs. Under READ COMMITTED the
  -- next query sees commits we waited for, including new, earlier siblings.
  SELECT "periodCacheRevision", "historyCacheVersions" INTO previous_revision, versions
  FROM "public"."AccountBook" WHERE id = book_id FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN; END IF; -- cascading book deletion

  IF versions->>'revision' IS DISTINCT FROM previous_revision::text
    OR jsonb_typeof(versions->'base') IS DISTINCT FROM 'string' THEN
    versions := jsonb_build_object('base', previous_revision);
  END IF;

  -- Transaction headers carry no amounts or dates. The Booking triggers also
  -- run for nested creates, replacement edits and cascading deletes.
  IF transactions IS NOT NULL THEN
    SELECT least(changed_date, min("date")) INTO earliest
    FROM "public"."Booking"
    WHERE "accountBookId" = book_id AND "transactionId" = ANY(transactions);

    IF earliest IS NULL OR NOT isfinite(earliest) OR extract(year FROM earliest) NOT BETWEEN 1 AND 9999 THEN
      versions := '{}';
    ELSE
      cutoff := to_char(earliest, 'YYYY-MM');
      SELECT jsonb_object_agg(key, value) INTO versions
      FROM jsonb_each(versions)
      WHERE key = 'base' OR key COLLATE "C" < cutoff;
      versions := versions || jsonb_build_object(cutoff, revision);
      -- Bound the state even for imports spanning centuries. A reset is safe.
      IF (SELECT count(*) FROM jsonb_object_keys(versions)) > 257 THEN
        versions := '{}';
      END IF;
    END IF;
  END IF;

  UPDATE "public"."AccountBook"
  SET "periodCacheRevision" = revision,
      "historyCacheVersions" = CASE WHEN versions = '{}' THEN versions
        ELSE versions || jsonb_build_object('revision', revision) END
  WHERE id = book_id;
END;
$$;

-- Staging can restrict execution of new functions by default.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cashfolio_staging_seed') THEN
    GRANT EXECUTE ON FUNCTION "public"."advance_history_cache_revision"(TEXT, TIMESTAMP, TEXT[])
      TO cashfolio_staging_seed;
  END IF;
END; $$;

CREATE OR REPLACE FUNCTION "public"."advance_period_cache_revision_for_rows"()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  book_id TEXT;
  change RECORD;
BEGIN
  IF TG_TABLE_NAME = 'Booking' THEN
    FOR change IN
      SELECT "accountBookId", min("date") AS earliest, array_agg(DISTINCT "transactionId") AS ids
      FROM changed_rows GROUP BY "accountBookId" ORDER BY "accountBookId"
    LOOP
      PERFORM "public"."advance_history_cache_revision"(change."accountBookId", change.earliest, change.ids);
    END LOOP;
    RETURN NULL;
  END IF;
  FOR book_id IN
    SELECT DISTINCT "accountBookId" FROM changed_rows ORDER BY "accountBookId"
  LOOP
    IF TG_TABLE_NAME = 'Transaction' THEN
      PERFORM "public"."advance_history_cache_revision"(book_id, NULL, NULL);
    ELSE
      UPDATE "public"."AccountBook" SET "periodCacheRevision" = gen_random_uuid() WHERE id = book_id;
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."advance_period_cache_revision_for_updated_rows"()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  book_id TEXT;
  change RECORD;
BEGIN
  IF TG_TABLE_NAME = 'Booking' THEN
    FOR change IN
      SELECT "accountBookId", min("date") AS earliest, array_agg(DISTINCT "transactionId") AS ids
      FROM (
        SELECT "accountBookId", "transactionId", "date" FROM previous_rows
        UNION ALL
        SELECT "accountBookId", "transactionId", "date" FROM changed_rows
      ) AS affected GROUP BY "accountBookId" ORDER BY "accountBookId"
    LOOP
      PERFORM "public"."advance_history_cache_revision"(change."accountBookId", change.earliest, change.ids);
    END LOOP;
    RETURN NULL;
  END IF;
  FOR book_id IN
    SELECT "accountBookId" FROM changed_rows
    UNION
    SELECT "accountBookId" FROM previous_rows
    ORDER BY "accountBookId"
  LOOP
    IF TG_TABLE_NAME = 'Transaction' THEN
      PERFORM "public"."advance_history_cache_revision"(book_id, NULL, NULL);
    ELSE
      UPDATE "public"."AccountBook" SET "periodCacheRevision" = gen_random_uuid() WHERE id = book_id;
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;

COMMIT;
