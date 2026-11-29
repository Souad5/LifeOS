import { describe, expect, it } from "vitest";
import { pageItems } from "./table-pagination";

describe("pageItems", () => {
  it("shows every page when there are few", () => {
    expect(pageItems(0, 1)).toEqual([0]);
    expect(pageItems(3, 7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
  it("collapses the middle of a long list around the current page", () => {
    expect(pageItems(9, 20)).toEqual([0, "gap", 8, 9, 10, "gap", 19]);
  });
  it("shows a few extra pages next to either end", () => {
    expect(pageItems(0, 20)).toEqual([0, 1, 2, 3, "gap", 19]);
    expect(pageItems(19, 20)).toEqual([0, "gap", 16, 17, 18, 19]);
  });
  it("never repeats or skips a page by one", () => {
    for (let pages = 8; pages < 30; pages++)
      for (let p = 0; p < pages; p++) {
        const items = pageItems(p, pages);
        const nums = items.filter((x): x is number => x !== "gap");
        expect(new Set(nums).size).toBe(nums.length);
        expect(nums).toContain(p);
        items.forEach((x, i) => {
          if (x === "gap") expect((items[i + 1] as number) - (items[i - 1] as number)).toBeGreaterThan(2);
        });
      }
  });
});
