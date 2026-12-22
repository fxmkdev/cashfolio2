import { describe, expect, it, vi } from "vitest";
import { createHistoryVisits } from "./-history-visits";
import {
  historyBatch,
  historyRequest,
  signal,
  fetcher,
} from "./-history-loading.test-support";

const identity = {
  userId: "user",
  revision: "r1",
  utcDay: "2026-03-18",
  publication: "2026-03-17",
};
const fresh = { ...identity, validUntil: 100 };
const batch = { ...historyBatch(["2026-03"]), freshness: fresh };

function setup() {
  const fetch = fetcher().mockResolvedValue(batch);
  const validate = vi.fn(async () => ({ ...identity, now: 1 }));
  const visits = createHistoryVisits(fetch, validate);
  const publish = vi.fn();
  const load = (request = historyRequest, s = signal()) =>
    visits.load(request, s, publish);
  return { load, fetch, validate, visits, publish };
}

describe("History in-app visits", () => {
  it("publishes only after validation and never extends expiry", async () => {
    const { load, fetch, validate, publish } = setup();
    await load();
    const snapshot = publish.mock.calls[0]![0];
    expect(validate).not.toHaveBeenCalled();
    const pending = load();
    expect(publish).toHaveBeenCalledTimes(1);
    await pending;
    expect(validate).toHaveBeenCalledExactlyOnceWith(
      "book",
      expect.any(AbortSignal),
    );
    expect(publish.mock.calls[1]![0]).toBe(snapshot);
    expect(fetch).toHaveBeenCalledOnce();
    validate.mockResolvedValueOnce({ ...identity, now: 100 });
    await load();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    { scenario: "device sleep", monotonicMs: 10, wallMs: 60_000 },
    { scenario: "a clock rollback", monotonicMs: 120, wallMs: -60_000 },
  ])(
    "discards an entry that expires during validation across $scenario",
    async ({ monotonicMs, wallMs }) => {
      const { load, fetch, validate } = setup();
      await load();
      const monotonic = vi.spyOn(performance, "now").mockReturnValue(0);
      const wall = vi.spyOn(Date, "now").mockReturnValue(100_000);
      validate.mockImplementationOnce(async () => {
        monotonic.mockReturnValue(monotonicMs);
        wall.mockReturnValue(100_000 + wallMs);
        return { ...identity, now: 2 };
      });
      try {
        await load();
        expect(fetch).toHaveBeenCalledTimes(2);
      } finally {
        monotonic.mockRestore();
        wall.mockRestore();
      }
    },
  );

  it.each(["userId", "revision", "utcDay", "publication"] as const)(
    "drops all stale selections after %s changes",
    async (field) => {
      const { load, validate, fetch } = setup();
      const year = { ...historyRequest, mode: "year" as const };
      await load();
      await load(year);
      validate.mockResolvedValueOnce({
        ...identity,
        [field]: "changed",
        now: 2,
      });
      await load();
      await load(year);
      expect(fetch).toHaveBeenCalledTimes(4);
      expect(validate).toHaveBeenCalledOnce();
    },
  );

  it("isolates books, locales and active scopes, limits entries to eight and bypasses on retry", async () => {
    const { load, fetch, visits } = setup();
    await load();
    await load({ ...historyRequest, locale: "en-US" });
    await load({
      ...historyRequest,
      scopedMetric: "income",
      incomeScope: "account:food",
    });
    expect(fetch).toHaveBeenCalledTimes(3);
    for (let i = 0; i < 8; i++)
      await load({ ...historyRequest, accountBookId: String(i) });
    await load();
    visits.forget(historyRequest);
    await load();
    visits.clear();
    await load();
    expect(fetch).toHaveBeenCalledTimes(14);
  });

  it("does not show cached data on failed authorization or cancellation", async () => {
    const { load, validate, publish } = setup();
    await load();
    const controller = new AbortController();
    const pending = load(historyRequest, controller.signal);
    controller.abort();
    await expect(pending).rejects.toThrow();
    validate.mockRejectedValueOnce(new Error("denied"));
    await expect(load()).rejects.toThrow("denied");
    expect(publish).toHaveBeenCalledOnce();
    await load();
    expect(validate).toHaveBeenCalledTimes(2);
  });

  it("honors the earliest expiry, including a provisional point in the first batch", async () => {
    const { load, fetch, validate } = setup();
    const first = {
      ...historyBatch(["2026-03"], "2026-03"),
      freshness: { ...fresh, validUntil: 0 },
    };
    fetch.mockResolvedValueOnce(first).mockResolvedValueOnce({
      ...historyBatch(["2026-02"]),
      freshness: fresh,
    });
    await load();
    await load();
    expect(validate).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("rejects mixed identity and publication during backfill and discards failed work", async () => {
    const { load, fetch, validate, publish } = setup();
    for (const field of ["userId", "publication"]) {
      fetch
        .mockResolvedValueOnce({ ...batch, nextBefore: "2026-03" })
        .mockResolvedValueOnce({
          ...historyBatch(["2026-02"]),
          freshness: { ...fresh, [field]: "changed" },
        });
      await expect(load()).rejects.toThrow("changed");
    }
    expect(publish).not.toHaveBeenCalled();
    await load();
    expect(validate).not.toHaveBeenCalled();
  });
});
