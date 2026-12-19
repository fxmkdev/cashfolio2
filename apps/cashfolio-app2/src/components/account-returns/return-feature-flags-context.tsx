import { createContext, useContext, type ReactNode } from "react";
import {
  disabledReturnFeatureFlags,
  type ReturnFeatureFlags,
} from "@/shared/accounts/return-feature-flags";

const ReturnFeatureFlagsContext = createContext<ReturnFeatureFlags>(
  disabledReturnFeatureFlags,
);

export function ReturnFeatureFlagsProvider({
  flags,
  children,
}: {
  flags: ReturnFeatureFlags;
  children: ReactNode;
}) {
  return (
    <ReturnFeatureFlagsContext value={flags}>
      {children}
    </ReturnFeatureFlagsContext>
  );
}

export function useReturnFeatureFlags(): ReturnFeatureFlags {
  return useContext(ReturnFeatureFlagsContext);
}
