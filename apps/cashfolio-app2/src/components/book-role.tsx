import { createContext, useContext, useMemo } from "react";
import type { AccountBookRole } from "@/.prisma-client/enums";

// Standalone editor stories render outside the book layout.
export const BookRoleContext = createContext<AccountBookRole>("OWNER");
export function useCanEditBook() {
  return useContext(BookRoleContext) === "OWNER";
}

// Keep the grid's column definitions stable while navigating or filtering.
export function useBookColumns<T extends object>(columns: T[]) {
  const canEdit = useCanEditBook();
  return useMemo(
    () =>
      canEdit
        ? columns
        : columns.filter(
            (column) => !("colId" in column) || column.colId !== "actions",
          ),
    [canEdit, columns],
  );
}
