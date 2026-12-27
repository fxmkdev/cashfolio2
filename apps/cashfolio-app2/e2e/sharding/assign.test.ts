import { expect, it } from "vitest";
import { assignShards } from "./assign";

it("assigns the longest files first and breaks ties by path and shard", () => {
  const durations = { a: 1, b: 5, c: 5, d: 10, e: 4, f: 5 };
  const files = Object.keys(durations);
  const expected = new Map([
    ["d", 1],
    ["b", 2],
    ["c", 3],
    ["f", 2],
    ["e", 3],
    ["a", 3],
  ]);
  expect(assignShards(files, durations, 3)).toEqual(expected);
  expect(assignShards(files.toReversed(), durations, 3)).toEqual(expected);
});

it("uses the median for new files and never schedules removed files", () => {
  const durations = { slow: 100, medium: 10, fast: 2, removed: 4 };
  const files = ["new", "fast", "slow", "medium", "nested/new"];
  const shards = assignShards(files, durations, 3);
  expect([...shards]).toEqual([
    ["slow", 1],
    ["medium", 2],
    ["nested/new", 3],
    ["new", 3],
    ["fast", 3],
  ]);
});

it("accounts for both workers even when a shard has more total work", () => {
  const durations = { a: 10, b: 8, c: 7, d: 3, e: 2 };
  // Shard 2 has more work (8 + 7 vs 10 + 3), but e can follow c and
  // finish at 9, before a finishes at 10 on shard 1.
  expect([...assignShards(Object.keys(durations), durations, 2)]).toEqual([
    ["a", 1],
    ["b", 2],
    ["c", 2],
    ["d", 1],
    ["e", 2],
  ]);
});

it("distributes all discovered files even without timing history", () => {
  expect([...assignShards(["c", "a", "b", "d"], {}, 3)]).toEqual([
    ["a", 1],
    ["b", 2],
    ["c", 3],
    ["d", 1],
  ]);
});
