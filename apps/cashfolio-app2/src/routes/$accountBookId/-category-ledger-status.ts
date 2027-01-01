import { createContext, useContext, useLayoutEffect } from "react";

export type CategoryLedgerStatus = {
  id: string;
  isActive: boolean;
};

export const CategoryLedgerStatusContext = createContext<
  (status: CategoryLedgerStatus | undefined) => void
>(() => {});

// A failed save refreshes ledger constraints without replacing the router
// snapshot. Keep the sidebar override only while the two statuses differ.
export function useCategoryLedgerStatus(
  category: CategoryLedgerStatus | undefined,
  loadedActive: boolean,
) {
  const setStatus = useContext(CategoryLedgerStatusContext);
  const id = category?.id;
  const isActive = category?.isActive;
  useLayoutEffect(() => {
    if (!id || isActive === undefined || isActive === loadedActive) return;
    setStatus({ id, isActive });
    return () => setStatus(undefined);
  }, [id, isActive, loadedActive, setStatus]);
}
