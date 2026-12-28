import { useRefreshedMutationData } from "@/hooks/use-refreshed-mutation-data";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { bookNames, type BookNamesData } from "@/shared/accounts/book-names";

const RefreshContext = createContext<() => Promise<void>>(async () => {});
export const useRefreshBookNames = () => useContext(RefreshContext);
const BookNamesContext = createContext(
  bookNames({ languages: ["en"], accounts: [], groups: [] }, "en"),
);
export const useBookNames = () => useContext(BookNamesContext);

/** Retry pickers resolve refreshed account IDs against the book's names and paths. */
export function useRefreshedBookData<T>(source: T, load: () => Promise<T>) {
  const refreshNames = useRefreshBookNames();
  return useRefreshedMutationData(source, async () => {
    const [page] = await Promise.all([load(), refreshNames()]);
    return page;
  });
}

export function BookNamesProvider({
  data: source,
  loadNames,
  children,
}: {
  data: BookNamesData;
  loadNames?: () => Promise<BookNamesData>;
  children: ReactNode;
}) {
  const { data, refresh } = useRefreshedMutationData(
    source,
    loadNames ?? (async () => source),
  );
  const { i18n } = useTranslation();
  const value = useMemo(
    () => bookNames(data, i18n.language),
    [data, i18n.language],
  );
  return (
    <BookNamesContext.Provider value={value}>
      <RefreshContext.Provider value={refresh}>
        {children}
      </RefreshContext.Provider>
    </BookNamesContext.Provider>
  );
}
