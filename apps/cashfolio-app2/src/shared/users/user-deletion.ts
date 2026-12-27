export type UserDeletionAccountBook = {
  id: string;
  name: string;
  viewerCount?: number;
};

export type UserDeletionPreview = {
  displayName: string;
  accountBooksToDelete: UserDeletionAccountBook[];
  accountBooksToUnlink: UserDeletionAccountBook[];
};
