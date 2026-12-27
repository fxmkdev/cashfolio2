import { expect, it } from "vitest";
import { planUserDeletionFromLinks } from "./user-deletion-plan";

it("warns about every Viewer of a shared book owned by this user", () => {
  const plan = planUserDeletionFromLinks([
    {
      role: "OWNER",
      accountBook: {
        id: "shared",
        name: "Household",
        _count: { userLinks: 3 },
      },
    },
  ]);
  expect(plan.accountBooksToDelete).toEqual([
    { id: "shared", name: "Household", viewerCount: 2 },
  ]);
  expect(plan.accountBooksToUnlink).toEqual([]);
});

it("deletes owned books and leaves books viewed by the user", () => {
  const plan = planUserDeletionFromLinks([
    {
      role: "OWNER",
      accountBook: {
        id: "book-1",
        name: "Private Book",
        _count: { userLinks: 1 },
      },
    },
    {
      role: "VIEWER",
      accountBook: {
        id: "book-2",
        name: "Shared Book",
        _count: { userLinks: 2 },
      },
    },
  ]);
  expect(plan).toEqual({
    accountBooksToDelete: [
      { id: "book-1", name: "Private Book", viewerCount: 0 },
    ],
    accountBooksToUnlink: [{ id: "book-2", name: "Shared Book" }],
  });
});
