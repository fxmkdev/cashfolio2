-- Older app instances still omit this column during a rolling deployment.
ALTER TABLE "User" ADD COLUMN "language" TEXT DEFAULT 'en';
