import type { UserDeletionAccountBook } from "../shared/users/user-deletion";

export type {
  UserDeletionAccountBook,
  UserDeletionPreview,
} from "../shared/users/user-deletion";

export type LinkedAccountBook = {
  role: "OWNER" | "VIEWER";
  accountBook: {
    id: string;
    name: string;
    _count: {
      userLinks: number;
    };
  };
};

export type DeletionPlan = {
  accountBooksToDelete: UserDeletionAccountBook[];
  accountBooksToUnlink: UserDeletionAccountBook[];
};

export function planUserDeletionFromLinks(
  links: LinkedAccountBook[],
): DeletionPlan {
  const accountBooksToDelete: UserDeletionAccountBook[] = [];
  const accountBooksToUnlink: UserDeletionAccountBook[] = [];

  for (const link of links) {
    const accountBook = {
      id: link.accountBook.id,
      name: link.accountBook.name,
    };

    if (link.role === "OWNER") {
      accountBooksToDelete.push({
        ...accountBook,
        viewerCount: link.accountBook._count.userLinks - 1,
      });
    } else {
      accountBooksToUnlink.push(accountBook);
    }
  }

  return { accountBooksToDelete, accountBooksToUnlink };
}
