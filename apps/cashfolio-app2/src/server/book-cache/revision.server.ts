import type { BookReadClient } from "../book-read-client";

export async function readBookRevision(
  db: Pick<BookReadClient, "accountBook">,
  accountBookId: string,
) {
  const book = await db.accountBook.findUniqueOrThrow({
    where: { id: accountBookId },
    select: { periodCacheRevision: true },
  });
  return book.periodCacheRevision;
}
