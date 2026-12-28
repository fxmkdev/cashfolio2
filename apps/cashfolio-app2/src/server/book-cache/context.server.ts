import { prisma } from "../../prisma.server";
import { rethrowResourceError } from "../resource-error";
import type { BookReadClient } from "../book-read-client";

export const BOOK_CACHE_TTL_SECONDS = 24 * 60 * 60;

let hasWarnedBookCacheNamespaceFailure = false;
let hasWarnedBookCacheGenerationReadFailure = false;

export function formatUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function getBookCacheNamespace(): string {
  const rawCacheEnv = process.env.PERIOD_BASE_CACHE_ENV?.trim();
  if (rawCacheEnv) {
    return rawCacheEnv;
  }

  if (!hasWarnedBookCacheNamespaceFailure) {
    console.error(
      "PERIOD_BASE_CACHE_ENV must be set when Redis-backed period cache is enabled.",
    );
    hasWarnedBookCacheNamespaceFailure = true;
  }

  throw new Error(
    "PERIOD_BASE_CACHE_ENV must be set when Redis-backed period cache is enabled.",
  );
}

export async function readBookRevision(
  accountBookId: string,
  db: Pick<BookReadClient, "accountBook"> = prisma,
) {
  const book = await db.accountBook.findUniqueOrThrow({
    where: { id: accountBookId },
    select: { periodCacheRevision: true },
  });
  return book.periodCacheRevision;
}

// A failed optional lookup disables caching. Snapshot checks use the strict reader.
export async function tryReadBookRevision(args: {
  accountBookId: string;
}): Promise<string | null> {
  try {
    return await readBookRevision(args.accountBookId);
  } catch (error) {
    rethrowResourceError(error);
    if (!hasWarnedBookCacheGenerationReadFailure) {
      console.warn(
        "Failed to read account-book cache revision; continuing uncached.",
        error,
      );
      hasWarnedBookCacheGenerationReadFailure = true;
    }
  }

  return null;
}
