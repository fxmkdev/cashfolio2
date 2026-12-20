import { describe, expect, it } from "vitest";
import { loadCompleteHistory } from "./-history-loading";
import {
  fetcher,
  historyBatch,
  historyRequest,
  signal,
} from "./-history-loading.test-support";

describe("History scope merging", () => {
  it("retains investment grouping and selection found only in older batches", async () => {
    const scope = "gain-loss-investment:EQUITIES:managed-portfolios" as const;
    const newest = historyBatch(["2026-02"], "2026-02");
    const oldest = historyBatch(["2026-01"]);
    newest.scopeSelection.gainsLosses = oldest.scopeSelection.gainsLosses =
      scope;
    const investment = {
      value: scope,
      label: "Equities / Total Value Accounts",
      treeLabel: "Total Value Accounts",
      kind: "gainLoss" as const,
      grouping: "assetClass" as const,
      parentValue: "asset-class:EQUITIES" as const,
    };
    oldest.scopeOptions.gainsLosses.push(
      {
        value: "asset-class:EQUITIES",
        label: "Equities",
        kind: "gainLoss",
        grouping: "assetClass",
      },
      investment,
    );
    const fetch = fetcher()
      .mockResolvedValueOnce(newest)
      .mockResolvedValueOnce(oldest);
    const history = await loadCompleteHistory(
      { ...historyRequest, scopedMetric: "gainsLosses", gainLossScope: scope },
      fetch,
      signal(),
    );
    expect(history.scopeSelection.gainsLosses).toBe(scope);
    expect(history.scopeOptions.gainsLosses).toContainEqual(investment);
    expect(history.points).toHaveLength(2);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("normalizes invalid calculation scopes after merging, then reloads before publication", async () => {
    const invalid = historyBatch(["2026-01"]);
    invalid.scopeSelection.income = "account:missing";
    invalid.points[0].income = 0;
    const fetch = fetcher()
      .mockResolvedValueOnce(invalid)
      .mockResolvedValueOnce(historyBatch(["2026-01"]));
    const history = await loadCompleteHistory(
      {
        ...historyRequest,
        incomeScope: "account:missing",
        scopedMetric: "income",
      },
      fetch,
      signal(),
    );
    expect(history.points[0].income).toBe(1);
    expect(fetch.mock.calls[1][0].incomeScope).toBe("total");
  });

  it("stops if calculation scope normalization cannot stabilize", async () => {
    const invalid = historyBatch(["2026-01"]);
    invalid.scopeSelection.income = "account:missing";
    const fetch = fetcher().mockResolvedValue(invalid);
    await expect(
      loadCompleteHistory(
        {
          ...historyRequest,
          incomeScope: "account:missing",
          scopedMetric: "income",
        },
        fetch,
        signal(),
      ),
    ).rejects.toThrow("scopes changed");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("retains scopes found only in older batches", async () => {
    const newest = historyBatch(["2026-02"], "2026-02");
    const oldest = historyBatch(["2026-01"]);
    newest.scopeSelection.income = oldest.scopeSelection.income =
      "account:older";
    oldest.scopeOptions.income.push({
      value: "account:older",
      label: "Older",
      kind: "account",
    });
    const fetch = fetcher()
      .mockResolvedValueOnce(newest)
      .mockResolvedValueOnce(oldest);
    const history = await loadCompleteHistory(
      { ...historyRequest, incomeScope: "account:older" },
      fetch,
      signal(),
    );
    expect(history.scopeSelection.income).toBe("account:older");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("normalizes inactive scopes without unnecessary recalculation", async () => {
    const batch = historyBatch(["2026-01"]);
    batch.scopeSelection.income = "account:missing";
    const fetch = fetcher().mockResolvedValueOnce(batch);
    const history = await loadCompleteHistory(
      { ...historyRequest, incomeScope: "account:missing" },
      fetch,
      signal(),
    );
    expect(history.scopeSelection.income).toBe("total");
    expect(fetch).toHaveBeenCalledOnce();
  });
});

it("keeps custom class ordering and nested investment selections when merging History batches", async () => {
  const selection =
    "gain-loss-investment:child-first:managed-portfolios" as const;
  const newest = historyBatch(["2026-02"], "2026-02"),
    oldest = historyBatch(["2026-01"]);
  for (const batch of [newest, oldest])
    batch.scopeSelection.gainsLosses = selection;
  const rootFirst = {
    value: "asset-class:z-root" as const,
    label: "Z First",
    kind: "gainLoss" as const,
    sortOrder: 0,
  };
  const rootLast = {
    value: "asset-class:a-root" as const,
    label: "A Last",
    kind: "gainLoss" as const,
    sortOrder: 1,
  };
  newest.scopeOptions.gainsLosses.push(rootLast, rootFirst);
  oldest.scopeOptions.gainsLosses.push(
    rootFirst,
    rootLast,
    {
      value: "asset-class:child-last",
      label: "Z First / A Last",
      parentValue: rootFirst.value,
      kind: "gainLoss",
      sortOrder: 1,
    },
    {
      value: "gain-loss-investment:z-root:CURRENCY:USD",
      label: "Z First / USD",
      parentValue: rootFirst.value,
      kind: "gainLoss",
    },
    {
      value: selection,
      label: "Z First / Z First / Total Value Accounts",
      parentValue: "asset-class:child-first",
      kind: "gainLoss",
    },
    {
      value: "asset-class:child-first",
      label: "Z First / Z First",
      parentValue: rootFirst.value,
      kind: "gainLoss",
      sortOrder: 0,
    },
  );
  const fetchBatch = fetcher()
    .mockResolvedValueOnce(newest)
    .mockResolvedValueOnce(oldest);
  const result = await loadCompleteHistory(
    {
      ...historyRequest,
      scopedMetric: "gainsLosses",
      gainLossScope: selection,
    },
    fetchBatch,
    signal(),
  );
  expect(result.scopeSelection.gainsLosses).toBe(selection);
  expect(result.scopeOptions.gainsLosses.map((option) => option.value)).toEqual(
    [
      "total",
      rootFirst.value,
      "asset-class:child-first",
      selection,
      "asset-class:child-last",
      "gain-loss-investment:z-root:CURRENCY:USD",
      rootLast.value,
    ],
  );
});
