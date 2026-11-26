import { describe, expect, it } from "vitest";
import { expandOccurrences, occurrenceInstant } from "../src/modules/tasks/recurrence";

const range = { startDate: "2026-11-26", fromDate: "2026-11-26", throughDate: "2026-12-02" };

describe("expandOccurrences", () => {
  it("daily yields every day inclusive", () => {
    expect(expandOccurrences({ rule: { kind: "daily" }, ...range })).toEqual([
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
  });

  it("every_n_days anchors on startDate", () => {
    expect(expandOccurrences({ rule: { kind: "every_n_days", n: 3 }, ...range })).toEqual([
      "2026-11-26",
      "2026-11-29",
      "2026-12-02",
    ]);
    expect(
      expandOccurrences({ rule: { kind: "every_n_days", n: 3 }, ...range, fromDate: "2026-11-27" }),
    ).toEqual(["2026-11-29", "2026-12-02"]);
  });

  it("weekdays [1,3,5] only Mon/Wed/Fri", () => {
    // 2026-11-26 is a Thursday.
    expect(expandOccurrences({ rule: { kind: "weekdays", days: [1, 3, 5] }, ...range })).toEqual([
      "2026-11-27",
      "2026-11-30",
      "2026-12-02",
    ]);
  });

  it("monthly_day 31 clamps to Feb 28/29 and 30-day months", () => {
    const rule = { kind: "monthly_day", day: 31 } as const;
    const r = (startDate: string, throughDate: string) =>
      expandOccurrences({ rule, startDate, fromDate: startDate, throughDate });
    expect(r("2027-01-01", "2027-04-30")).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(r("2028-02-01", "2028-02-29")).toEqual(["2028-02-29"]);
  });

  it("until is inclusive, count stops generation across calls", () => {
    expect(expandOccurrences({ rule: { kind: "daily", until: "2026-11-28" }, ...range })).toHaveLength(3);
    const counted = { kind: "daily", count: 3 } as const;
    expect(expandOccurrences({ rule: counted, ...range })).toEqual([
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
    ]);
    // A later window never produces more than the 3 total.
    expect(
      expandOccurrences({
        rule: counted,
        startDate: "2026-11-26",
        fromDate: "2026-11-28",
        throughDate: "2027-01-01",
      }),
    ).toEqual(["2026-11-28"]);
  });

  it("empty when fromDate > throughDate", () => {
    expect(
      expandOccurrences({
        rule: { kind: "daily" },
        startDate: "2026-11-26",
        fromDate: "2026-12-05",
        throughDate: "2026-12-01",
      }),
    ).toEqual([]);
  });
});

describe("occurrenceInstant", () => {
  it("09:00 Asia/Dhaka = 03:00Z", () => {
    expect(occurrenceInstant("2026-11-26", "09:00", "Asia/Dhaka").toISOString()).toBe(
      "2026-11-26T03:00:00.000Z",
    );
  });

  it("09:00 Europe/London is 09:00Z before and 08:00Z after the March change", () => {
    expect(occurrenceInstant("2027-03-27", "09:00", "Europe/London").toISOString()).toBe(
      "2027-03-27T09:00:00.000Z",
    );
    expect(occurrenceInstant("2027-03-29", "09:00", "Europe/London").toISOString()).toBe(
      "2027-03-29T08:00:00.000Z",
    );
  });

  it("nonexistent local time (spring-forward gap) resolves to a valid instant after the gap start", () => {
    const d = occurrenceInstant("2027-03-28", "01:30", "Europe/London");
    expect(Number.isNaN(d.getTime())).toBe(false);
    expect(d.getTime()).toBeGreaterThanOrEqual(Date.parse("2027-03-28T01:00:00.000Z"));
    expect(d.getTime()).toBeLessThanOrEqual(Date.parse("2027-03-28T02:00:00.000Z"));
  });
});
