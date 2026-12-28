import { submitImport } from "./submit-import";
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
  const create = vi.fn(async () => [{ id: "tx-1" }]);
  const openLedger = vi.fn(async () => {});
  const invalidate = vi
    .fn(async () => {})
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockRejectedValueOnce({ code: "account_book_busy" });
  onSubmit.mockImplementation((transactions) =>
    submitImport({
      transactions,
      create,
      refreshLedger: invalidate,
      openLedger,
    }),
  );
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
  expect(invalidate).toHaveBeenCalledTimes(3);
  expect(openLedger).toHaveBeenCalledExactlyOnceWith({
    transactionId: "tx-1",
    period: undefined,
  });
  expect(create).toHaveBeenCalledOnce();
  expect(onSubmit).toHaveBeenCalledOnce();
  expect(refreshChoices).not.toHaveBeenCalled();
});
it.each([
  new TypeError("Failed to fetch"),
  new Error("Gateway Timeout"),
  new SyntaxError("Unexpected end of JSON input"),
  new Error("private diagnostics"),
  { code: "unknown", message: "private diagnostics" },
  { code: "statementRejected", reason: "earlyDate", date: "bad" },
])(
  "locks the review on ambiguous failure %j even after refreshing choices",
  async (error) => {
    const { onSubmit, refreshChoices, render } = setup();
    onSubmit.mockRejectedValue(error);
    const original = render();
    await original.submit(batch);
    await render().submitState.refreshConstraints();
    await original.submit(batch);
    await render().submit(batch);
    expect(render()).toMatchObject({ confirmed: false, uncertain: true });
    expect(render().submitState.submissionError).toEqual({
      isBusy: false,
      isUncertainOutcome: true,
    });
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(refreshChoices).toHaveBeenCalledTimes(2);
  },
);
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

it.each([
  { receipt: undefined },
  { receipt: new Response("<html/>") },
  { receipt: [] },
  { receipt: [{ id: "   " }] },
  { receipt: [{ id: 123 }] },
  { receipt: [{ id: "tx" }, { id: "tx" }] },
])(
  "requires a complete confirmation before opening the ledger %j",
  async ({ receipt }) => {
    const { onSubmit, render } = setup();
    const create = vi.fn(async () => receipt as { id: string }[]);
    const invalidate = vi.fn(async () => {});
    onSubmit.mockImplementation((transactions) =>
      submitImport({
        transactions,
        create,
        refreshLedger: invalidate,
        openLedger: vi.fn(),
      }),
    );
    const rows =
      Array.isArray(receipt) && receipt.length === 2
        ? [...batch, ...batch]
        : batch;
    await render().submit(rows);
    await render().submit(rows);
    expect(render()).toMatchObject({ confirmed: false, uncertain: true });
    expect(invalidate).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledOnce();
  },
);
it.each([
  { code: "importLimit", limit: "transactions" },
  { code: "statementRejected", reason: "sum" },
])("allows correcting a known rejection %j", async (error) => {
  const { onSubmit, render } = setup();
  onSubmit.mockRejectedValueOnce(error).mockResolvedValueOnce(async () => {});
  await render().submit(batch);
  expect(render()).toMatchObject({ confirmed: false, uncertain: false });
  await render().submit(batch);
  expect(render().confirmed).toBe(true);
});
