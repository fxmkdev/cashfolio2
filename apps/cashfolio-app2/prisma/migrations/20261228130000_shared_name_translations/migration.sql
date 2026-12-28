ALTER TABLE "Account" ADD COLUMN "nameTranslations" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "AccountGroup" ADD COLUMN "nameTranslations" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "ClassificationNode" ADD COLUMN "nameTranslations" JSONB NOT NULL DEFAULT '{}';
