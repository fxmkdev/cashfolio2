import { describe, expect, it } from "vitest";
import {
  historyPeriodGeneration,
  readHistoryCacheVersions,
} from "./history-cache-versions";

const base = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const march = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
const revision = "cccccccc-cccc-4ccc-cccc-cccccccccccc";

describe("History period versions", () => {
  it("uses the last change through the end of each explicit period", () => {
    const versions = readHistoryCacheVersions(
      {
        base,
        revision,
        "2025-03": march,
        "2026-01": revision,
      },
      revision,
    );
    const key = (period: string) =>
      historyPeriodGeneration(period, revision, versions);
    expect(key("2024")).toBe(base);
    expect(key("2025-02")).toBe(base);
    expect(key("2025-03")).toBe(march);
    expect(key("2025-12")).toBe(march);
    expect(key("2025")).toBe(march);
    expect(key("2026-01")).toBe(revision);
    expect(key("2026")).toBe(revision);
    expect(key("last-month")).toBe(revision);
  });

  it.each([
    null,
    {},
    { base, revision: march },
    { revision, base: "bad" },
    { revision, base, "2025-13": march },
    { revision, base, "2025-01": 12 },
    { revision, base, "2025-01": "bad" },
  ])("falls back to the current book revision for %j", (state) => {
    const versions = readHistoryCacheVersions(state, revision);
    expect(historyPeriodGeneration("2024", revision, versions)).toBe(revision);
  });
});
