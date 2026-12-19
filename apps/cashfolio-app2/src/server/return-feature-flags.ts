import { createServerFn } from "@tanstack/react-start";

export const getReturnFeatureFlags = createServerFn({ method: "GET" }).handler(
  async () => {
    const { readReturnFeatureFlags } =
      await import("./return-feature-flags.server");
    return readReturnFeatureFlags();
  },
);
