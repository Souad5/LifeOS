import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { applyOptimistic, mapList } from "./optimistic";

describe("mapList", () => {
  const up = (xs: number[]) => xs.map((x) => x + 1);
  it("maps a plain array, an {items} object and infinite pages", () => {
    expect(mapList([1, 2], up)).toEqual([2, 3]);
    expect(mapList({ items: [1], nextCursor: null }, up)).toEqual({ items: [2], nextCursor: null });
    expect(mapList({ pages: [{ items: [1] }, { items: [5] }], pageParams: [] }, up)).toEqual({
      pages: [{ items: [2] }, { items: [6] }],
      pageParams: [],
    });
  });
  it("leaves anything else alone", () => {
    expect(mapList("x", up)).toBe("x");
    expect(mapList(null, up)).toBe(null);
    expect(mapList({ other: 1 }, up)).toEqual({ other: 1 });
  });
});

describe("applyOptimistic", () => {
  it("changes cached data at once and the returned function puts it back", async () => {
    const qc = new QueryClient();
    qc.setQueryData(["list", "a"], [1, 2]);
    qc.setQueryData(["list", "b"], [3]);
    qc.setQueryData(["other"], [9]);
    const rollback = await applyOptimistic(qc, ["list"], (d) => (d as number[]).map((x) => x * 10));
    expect(qc.getQueryData(["list", "a"])).toEqual([10, 20]);
    expect(qc.getQueryData(["list", "b"])).toEqual([30]);
    expect(qc.getQueryData(["other"])).toEqual([9]); // not under the key
    rollback();
    expect(qc.getQueryData(["list", "a"])).toEqual([1, 2]);
    expect(qc.getQueryData(["list", "b"])).toEqual([3]);
  });
});
