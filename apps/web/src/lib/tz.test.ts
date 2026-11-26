import { describe, expect, it } from "vitest";
import { startOfDay, todayIn, todayRange } from "./tz";

describe("time zone helpers", () => {
  it("Asia/Dhaka (UTC+6) starts its day at 18:00Z the evening before", () => {
    expect(startOfDay("2026-11-27", "Asia/Dhaka").toISOString()).toBe("2026-11-26T18:00:00.000Z");
  });
  it("handles zones with daylight saving (London: GMT in winter, BST in summer)", () => {
    expect(startOfDay("2026-12-01", "Europe/London").toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(startOfDay("2026-07-01", "Europe/London").toISOString()).toBe("2026-06-30T23:00:00.000Z");
  });
  it("todayIn picks the local date, not the UTC date", () => {
    const now = new Date("2026-11-26T20:00:00Z"); // 02:00 on the 27th in Dhaka
    expect(todayIn("Asia/Dhaka", now)).toBe("2026-11-27");
    expect(todayIn("UTC", now)).toBe("2026-11-26");
  });
  it("todayRange spans exactly 24 hours", () => {
    const r = todayRange("Asia/Dhaka", new Date("2026-11-27T05:00:00Z"));
    expect(r).toEqual({ from: "2026-11-26T18:00:00.000Z", to: "2026-11-27T17:59:59.999Z" });
  });
});
