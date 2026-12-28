import { describe, expect, it, vi } from "vitest";
import { ACCOUNT_BOOK_BUSY_CODE } from "@/shared/resources/mutation-errors";
vi.mock(
  "react",
  async () => (await import("./organizer-test-hook-harness")).reactHooksMock,
);
import {
  render,
  ready,
  saved,
  setupOrganizerTests,
} from "./organizer-test-support";
import { createOrganizerStoryApi } from "./story-fixtures";
import {
  assetClassStoryNodes,
  createAssetClassStoryApi,
} from "./asset-class-story-fixtures";

setupOrganizerTests();

describe("asset class lifecycle recovery", () => {
  it("does not retry a delete with the same hierarchy but a different book revision", async () => {
    const api = createAssetClassStoryApi();
    const organizer = await ready(api);
    const before = organizer.snapshot!;
    const remove = vi
      .spyOn(api, "delete")
      .mockRejectedValueOnce({ code: ACCOUNT_BOOK_BUSY_CODE });
    vi.spyOn(api, "load").mockResolvedValue({
      ...before,
      deleteRevision: "restored",
    });
    await organizer.submitState.runSubmit(() =>
      organizer.performLifecycle(
        "delete",
        { id: "swiss", nodeType: "assetClass" },
        undefined,
        { replacementId: null, deleteRevision: before.deleteRevision! },
      ),
    );
    const refreshed = render(api);
    expect(refreshed.submitState.submissionError?.isBusy).toBe(true);
    expect(refreshed.retryDisabled).toBe(true);
    refreshed.retry();
    expect(remove).toHaveBeenCalledOnce();
  });
  it("passes replacement choice through one controller and never repeats a confirmed delete after refresh failure", async () => {
    const api = createAssetClassStoryApi();
    const organizer = await ready(api);
    const remove = vi.spyOn(api, "delete");
    const load = vi
      .spyOn(api, "load")
      .mockRejectedValue(new Error("Refresh failed"));
    const close = vi.fn();
    const confirmation = {
      replacementId: "cash",
      deleteRevision: organizer.snapshot!.deleteRevision!,
    };
    await organizer.submitState.runSubmit(() =>
      organizer.performLifecycle(
        "delete",
        { id: "swiss", nodeType: "assetClass" },
        close,
        confirmation,
      ),
    );
    expect(remove).toHaveBeenCalledExactlyOnceWith(
      { id: "swiss", nodeType: "assetClass" },
      confirmation,
    );
    expect(close).toHaveBeenCalledOnce();
    expect(
      render(api).snapshot?.nodes.some((node) => node.id === "swiss"),
    ).toBe(false);
    expect(render(api).blocked).toBe(true);
    render(api).retry();
    expect(remove).toHaveBeenCalledTimes(1);
    load.mockRestore();
    await render(api).submitState.refreshConstraints();
    expect(render(api).blocked).toBe(false);
    expect(
      render(api).snapshot?.nodes.find((node) => node.id === "cash"),
    ).toMatchObject({ activeCount: 2, archivedCount: 1 });
    expect(remove).toHaveBeenCalledTimes(1);
  });
});

describe("management editor submissions", () => {
  it("preserves a default on a move and records a same-text rename in the story API", async () => {
    const api = createAssetClassStoryApi([
      { ...assetClassStoryNodes[0], id: "EQUITIES", usesDefaultName: true },
      assetClassStoryNodes[2],
    ]);
    const edit = { id: "EQUITIES", parentId: "cash" };
    await api.save({ ...edit, nameAction: "keep" });
    const moved = (await api.load()).nodes[0];
    expect(moved).toMatchObject({
      ...edit,
      name: "Equities",
      usesDefaultName: true,
    });
    expect(moved).not.toHaveProperty("nameAction");
    await api.save({ ...edit, nameAction: "rename", name: "Equities" });
    expect((await api.load()).nodes[0]).toMatchObject({
      usesDefaultName: false,
    });
  });
  it("preserves category wording in shared editor errors", async () => {
    const api = { ...createOrganizerStoryApi(), kind: "categories" as const };
    const organizer = await ready(api);
    const message = "An account with this name already exists in this group";
    await organizer.submitState.runSubmit(() =>
      organizer.performEdit(async () => {
        throw new Error(message);
      }),
    );
    expect(render(api).submitState.submissionError?.message).toBe(
      "A category with this name already exists in this category group",
    );
  });
  it("refreshes and reveals an edited item without resetting the hierarchy", async () => {
    const api = createAssetClassStoryApi();
    const organizer = await ready(api);
    const close = vi.fn();
    await organizer.submitState.runSubmit(() =>
      organizer.performEdit(
        () =>
          api.save({
            nameAction: "rename",
            id: "swiss",
            name: "Updated Class",
            parentId: "cash",
          }),
        { id: "swiss", nodeType: "assetClass" },
        close,
      ),
    );
    expect(close).toHaveBeenCalledOnce();
    expect(
      render(api).snapshot?.nodes.find((node) => node.id === "swiss"),
    ).toMatchObject({ name: "Updated Class", parentId: "cash" });
    expect(render(api).revealIds).toEqual(["swiss"]);
  });
  it("recovers a committed creation by reading metadata without repeating the save", async () => {
    const api = createAssetClassStoryApi();
    const organizer = await ready(api);
    const write = vi.fn(() =>
      api.save({
        nameAction: "rename",
        name: "New Class",
        parentId: "equities",
      }),
    );
    const close = vi.fn();
    const load = vi
      .spyOn(api, "load")
      .mockRejectedValue(new Error("Read unavailable"));
    await organizer.submitState.runSubmit(() =>
      organizer.performEdit(write, undefined, close),
    );
    expect(close).toHaveBeenCalledOnce();
    expect(write).toHaveBeenCalledOnce();
    expect(render(api).submitState).toMatchObject({
      submissionError: null,
      refreshError: "afterCommit",
    });
    expect(render(api).blocked).toBe(true);
    render(api).retry();
    expect(write).toHaveBeenCalledOnce();
    load.mockRestore();
    await render(api).submitState.refreshConstraints();
    const created = render(api).snapshot?.nodes.find(
      (node) => node.name === "New Class",
    );
    expect(created).toBeDefined();
    expect(render(api).revealIds).toContain(created?.id);
    expect(render(api).blocked).toBe(false);
    expect(write).toHaveBeenCalledOnce();
  });
  it("clears a transient read failure without replaying a confirmed save", async () => {
    const api = createAssetClassStoryApi();
    const organizer = await ready(api);
    const load = vi
      .spyOn(api, "load")
      .mockRejectedValueOnce(new Error("Read unavailable"));
    const write = vi.fn(() =>
      api.save({
        nameAction: "rename",
        name: "New Class",
        parentId: "equities",
      }),
    );
    expect(
      await organizer.submitState.runSubmit(() => organizer.performEdit(write)),
    ).toBe(true);
    expect(load).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenCalledOnce();
    expect(render(api).submitState).toMatchObject({
      submissionError: null,
      refreshError: null,
    });
    expect(render(api).blocked).toBe(false);
  });
  it("blocks editing until editor constraints recover after a committed move", async () => {
    const api = createAssetClassStoryApi();
    const metadata = vi.fn(async () => {});
    render(api, saved, true, metadata);
    for (let i = 0; i < 12; i++) await Promise.resolve();
    const organizer = render(api, saved, true, metadata);
    const move = vi.spyOn(api, "move");
    metadata.mockRejectedValue(new Error("Editor metadata unavailable"));
    const canClose = await organizer.saveMove({
      items: [{ id: "swiss", nodeType: "assetClass" }],
      parentId: "cash",
      placement: "last",
    });
    expect(canClose).toBe(false);
    expect(render(api, saved, true, metadata).submitState.refreshError).toBe(
      "afterCommit",
    );
    expect(
      render(api, saved, true, metadata).snapshot?.nodes.find(
        (node) => node.id === "swiss",
      )?.parentId,
    ).toBe("cash");
    expect(
      render(api, saved, true, metadata).submitState.submissionError,
    ).toBeNull();
    expect(render(api, saved, true, metadata).blocked).toBe(true);
    const { refreshConstraints } = organizer.submitState;
    expect(await refreshConstraints()).toBe(false);
    expect(render(api, saved, true, metadata).submitState.refreshError).toBe(
      "afterCommit",
    );
    metadata.mockResolvedValue();
    expect(await refreshConstraints()).toBe(true);
    expect(move).toHaveBeenCalledOnce();
    expect(render(api, saved, true, metadata).blocked).toBe(false);
  });
});
