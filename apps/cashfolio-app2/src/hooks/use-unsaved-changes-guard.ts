import { trimPathRight, useBlocker, useMatch } from "@tanstack/react-router";
import { useCallback, useState } from "react";

export function useUnsavedChangesGuard(
  hasUnsavedChanges: boolean,
  {
    allowSamePageNavigation = false,
  }: { allowSamePageNavigation?: boolean } = {},
) {
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const { routeId, pathname } = useMatch({ strict: false });
  const blocker = useBlocker({
    // The departing view may still be mounted while a destination loader
    // redirects. Only block departures from the route that owns these edits.
    shouldBlockFn: useCallback(
      ({ current, next }) =>
        hasUnsavedChanges &&
        current.routeId === routeId &&
        // An index match ends in "/" even when the browser URL omits it.
        trimPathRight(current.pathname) === trimPathRight(pathname) &&
        (!allowSamePageNavigation ||
          next.routeId !== routeId ||
          trimPathRight(next.pathname) !== trimPathRight(pathname)),
      [hasUnsavedChanges, routeId, pathname, allowSamePageNavigation],
    ),
    enableBeforeUnload: hasUnsavedChanges,
    withResolver: true,
  });
  const isNavigationBlocked = blocker.status === "blocked";

  function requestConfirmation(action: () => void) {
    if (hasUnsavedChanges) {
      setPendingAction(() => action);
    } else {
      action();
    }
  }

  function cancel() {
    setPendingAction(null);
    blocker.reset?.();
  }

  function confirm() {
    setPendingAction(null);
    if (isNavigationBlocked) {
      blocker.proceed();
    } else {
      pendingAction?.();
    }
  }

  return {
    isConfirmationOpen: isNavigationBlocked || pendingAction !== null,
    isNavigationBlocked,
    requestConfirmation,
    cancel,
    confirm,
  };
}
