BEGIN;
LOCK TABLE "AccountBook", "UserAccountBookLink" IN SHARE ROW EXCLUSIVE MODE;
CREATE TYPE "AccountBookRole" AS ENUM ('OWNER', 'VIEWER');
-- Also handles books created by the preceding version during a rolling release.
ALTER TABLE "UserAccountBookLink"
  ADD COLUMN "invitedEmail" TEXT,
  ADD COLUMN role "AccountBookRole" NOT NULL DEFAULT 'OWNER';

-- Only synthetic datasets have multiple legacy links. Accept an explicit
-- book ID -> existing user ID map for those books, never infer an owner.
DO $migration$
DECLARE owners jsonb := nullif(current_setting('cashfolio.staging_book_owners',true),'')::jsonb;
BEGIN
  UPDATE "UserAccountBookLink" l SET role = 'VIEWER'
    WHERE owners ->> l."accountBookId" <> l."userId";
  IF EXISTS (
    SELECT b.id FROM "AccountBook" b
    LEFT JOIN "UserAccountBookLink" l ON l."accountBookId" = b.id AND l.role = 'OWNER'
    GROUP BY b.id HAVING count(l."userId") <> 1
  ) THEN
    RAISE EXCEPTION 'Expected exactly one owner per book. Resolve ownership before migrating (see deployment.md).';
  END IF;
END $migration$;
CREATE UNIQUE INDEX "one_book_owner" ON "UserAccountBookLink" ("accountBookId") WHERE role = 'OWNER';
CREATE INDEX "UserAccountBookLink_accountBookId_idx" ON "UserAccountBookLink" ("accountBookId");

-- Allow nested creation and cascading book deletion within one transaction.
CREATE FUNCTION check_book_owner() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE book_id text;
BEGIN
  IF TG_TABLE_NAME = 'AccountBook' THEN book_id := NEW.id;
  ELSE book_id := OLD."accountBookId";
  END IF;
  IF EXISTS (SELECT FROM "AccountBook" WHERE id = book_id)
    AND NOT EXISTS (SELECT FROM "UserAccountBookLink" WHERE "accountBookId" = book_id AND role = 'OWNER')
  THEN RAISE EXCEPTION 'Account book requires an owner' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER book_requires_owner AFTER INSERT ON "AccountBook"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_book_owner();
CREATE CONSTRAINT TRIGGER retain_book_owner AFTER DELETE OR UPDATE ON "UserAccountBookLink"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (OLD.role = 'OWNER') EXECUTE FUNCTION check_book_owner();

CREATE TABLE "AccountBookInvitation" (
  id TEXT PRIMARY KEY,
  "accountBookId" TEXT NOT NULL REFERENCES "AccountBook"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  email TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL UNIQUE,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  UNIQUE ("accountBookId", email)
);
COMMIT;
