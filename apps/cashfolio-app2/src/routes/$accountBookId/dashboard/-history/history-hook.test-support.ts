import { afterEach, vi } from "vitest";
import {
  harness,
  renderHook,
} from "@/components/hierarchy-organize/organizer-test-hook-harness";

vi.mock("react", async () => {
  const { reactHooksMock } =
    await import("@/components/hierarchy-organize/organizer-test-hook-harness");
  return {
    ...reactHooksMock,
    useMemo: (create: () => unknown, deps: unknown[]) => {
      const memo = reactHooksMock.useCallback(create, deps);
      if (memo === create) harness.slots[harness.cursor] = create();
      return harness.slots[harness.cursor++];
    },
  };
});
vi.mock("react-i18next", () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});
vi.mock("@/hooks/use-report-labels", () => ({
  useHistoryScopeLabels: (options: unknown) => options,
}));
afterEach(() => {
  harness.cleanups.forEach((clean) => clean());
  harness.cleanups.length = 0;
  harness.slots.length = 0;
});

export { renderHook };
export const settle = () =>
  new Promise<void>((resolve) => setImmediate(resolve));
