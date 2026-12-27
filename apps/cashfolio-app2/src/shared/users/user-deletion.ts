export type UserDeletionAccountBook = {
  id: string;
  name: string;
  viewerCount?: number;
};

export type UserDeletionPreview = {
  displayName: string | null;
  accountBooksToDelete: UserDeletionAccountBook[];
  accountBooksToUnlink: UserDeletionAccountBook[];
};
// Compare the impact shown in the self-service warning regardless of display order.
export function sharedBookImpact(
  books: Pick<UserDeletionAccountBook, "id" | "viewerCount">[],
) {
  return JSON.stringify(
    books
      .filter((book) => book.viewerCount)
      .map(({ id, viewerCount }) => [id, viewerCount] as const)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
}
