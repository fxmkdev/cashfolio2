import { beforeEach, afterEach, expect, it, vi } from "vitest";
import {
  harness,
  renderHook,
} from "@/components/hierarchy-organize/organizer-test-hook-harness";
import {
  useImportSubmission,
  type SubmitImport,
} from "./use-import-submission";
vi.mock(
  "react",
  async () =>
    (
      await import("@/components/hierarchy-organize/organizer-test-hook-harness")
    ).reactHooksMock,
);

beforeEach(() => {
  harness.slots = [];
  harness.cleanups = [];
});
afterEach(() => {
  harness.cleanups.forEach((cleanup) => cleanup());
});

const batch = [{ description: "Lunch", bookings: [] }];
function setup() {
  const onSubmit = vi.fn<SubmitImport>();
  const refreshChoices = vi.fn(async () => {});
  const render = () =>
    renderHook(() =>
      useImportSubmission({
        onSubmit,
        refreshChoices,
        onSubmittingChange: vi.fn(),
      }),
    );
  return { onSubmit, refreshChoices, render };
}
it("retries only the ledger read after confirmation, including repeated refresh failures", async () => {
  const { onSubmit, refreshChoices, render } = setup();
  const read = vi
    .fn(async () => {})
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockRejectedValueOnce({ code: "account_book_busy" });
  onSubmit.mockResolvedValue(read);
  const original = render();
  await original.submit(batch);
  expect(render()).toMatchObject({
    confirmed: true,
    uncertain: false,
    submitState: { refreshError: "afterCommit", submissionError: null },
  });
  await render().submitState.refreshConstraints("afterCommit");
  expect(render().submitState.refreshError).toBe("afterCommit");
  await render().submitState.refreshConstraints("afterCommit");
  await original.submit(batch);
  await render().submit(batch);
  expect(render().confirmed).toBe(true);
  expect(render().submitState.refreshError).toBeNull();
  expect(read).toHaveBeenCalledTimes(3);
  expect(onSubmit).toHaveBeenCalledOnce();
  expect(refreshChoices).not.toHaveBeenCalled();
});
it("does not resubmit after losing the response, even after refreshing choices", async () => {
  const { onSubmit, refreshChoices, render } = setup();
  onSubmit.mockRejectedValue(new TypeError("Failed to fetch"));
  const original = render();
  await original.submit(batch);
  await render().submitState.refreshConstraints();
  await original.submit(batch);
  await render().submit(batch);
  expect(render()).toMatchObject({ confirmed: false, uncertain: true });
  expect(onSubmit).toHaveBeenCalledOnce();
  expect(refreshChoices).toHaveBeenCalledTimes(2);
});
it("allows explicit retry of a known rollback", async () => {
  const { onSubmit, render } = setup();
  onSubmit
    .mockRejectedValueOnce({ code: "account_book_busy" })
    .mockResolvedValueOnce(async () => {});
  await render().submit(batch);
  expect(render().submitState.submissionError?.isBusy).toBe(true);
  expect(onSubmit).toHaveBeenCalledOnce();
  await render().submit(batch);
  expect(render().confirmed).toBe(true);
  expect(onSubmit).toHaveBeenCalledTimes(2);
});
