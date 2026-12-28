import type { ParsedLocation, AnyRouter } from "@tanstack/react-router";

// A confirmed import belongs to one browser navigation. Never serialize it in
// history state: a reload gets a fresh SSR ledger without a client-side receipt.
let arrival: { key: string; transactionId: string } | undefined;

export function trackImportArrival(
  router: Pick<AnyRouter, "subscribe">,
  {
    accountBookId,
    accountId,
    period,
    transactionId,
  }: {
    accountBookId: string;
    accountId: string;
    period?: string;
    transactionId: string;
  },
) {
  const unsubscribe = router.subscribe("onBeforeNavigate", ({ toLocation }) => {
    const search: { period?: string; transactionId?: string } =
      toLocation.search;
    const key = toLocation.state.__TSR_key;
    if (
      !arrival &&
      key &&
      toLocation.pathname === `/${accountBookId}/${accountId}` &&
      search.period === period
    ) {
      arrival = { key, transactionId };
      return;
    }
    // A retry keeps the current entry. Success replaces it with the scroll
    // target. Back, Forward or leaving the ledger ends recovery as well.
    if (arrival && arrival.key === key && !search.transactionId) return;
    arrival = undefined;
    unsubscribe();
  });
}

export function pendingImport(location: ParsedLocation) {
  return arrival?.key === location.state.__TSR_key
    ? arrival?.transactionId
    : undefined;
}
