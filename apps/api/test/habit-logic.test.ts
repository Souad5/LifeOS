import { describe, expect, it } from "vitest";
import { computeStats, isScheduled } from "../src/modules/habits/logic";

// 2026-11-23 is a Monday.
const daily = { kind: "daily" } as const;
const log = (date: string, status: "COMPLETED" | "SKIPPED" | "INCOMPLETE") => ({ date, status });

describe("isScheduled", () => {
  it("daily is scheduled every day from the start date, never before", () => {
    expect(isScheduled(daily, "2026-11-23", "2026-11-23")).toBe(true);
    expect(isScheduled(daily, "2026-11-22", "2026-11-23")).toBe(false);
  });
  it("weekdays only on chosen days (0=Sun)", () => {
    const mwf = { kind: "weekdays", days: [1, 3, 5] } as const;
    expect(isScheduled(mwf, "2026-11-23", "2026-11-01")).toBe(true); // Mon
    expect(isScheduled(mwf, "2026-11-24", "2026-11-01")).toBe(false); // Tue
    expect(isScheduled(mwf, "2026-11-27", "2026-11-01")).toBe(true); // Fri
  });
  it("every_n_days anchors on the start date", () => {
    const every3 = { kind: "every_n_days", n: 3 } as const;
    expect([23, 24, 25, 26].map((d) => isScheduled(every3, `2026-11-${d}`, "2026-11-23"))).toEqual([
      true,
      false,
      false,
      true,
    ]);
  });
});

describe("computeStats", () => {
  const base = { schedule: daily, startDate: "2026-11-20", endDate: null };

  it("adherence = completed / eligible; skipped days are excluded from both", () => {
    const s = computeStats({
      ...base,
      today: "2026-11-25",
      logs: [
        log("2026-11-20", "COMPLETED"),
        log("2026-11-21", "SKIPPED"),
        log("2026-11-22", "COMPLETED"),
        log("2026-11-23", "INCOMPLETE"),
      ],
    });
    // eligible: 20,22,23,24 (21 skipped, 25 is today with no log = pending). completed: 20,22
    expect(s).toMatchObject({ completed: 2, skipped: 1, eligible: 4, missed: 2 });
    expect(s.adherence).toBeCloseTo(0.5);
  });

  it("unscheduled days are not missed and do not break or extend a streak", () => {
    const mwf = { kind: "weekdays", days: [1, 3, 5] } as const; // Mon Wed Fri
    const s = computeStats({
      schedule: mwf,
      startDate: "2026-11-23",
      endDate: null,
      today: "2026-11-29",
      logs: [log("2026-11-23", "COMPLETED"), log("2026-11-25", "COMPLETED"), log("2026-11-27", "COMPLETED")],
    });
    expect(s).toMatchObject({ eligible: 3, completed: 3, missed: 0, currentStreak: 3, bestStreak: 3 });
    expect(s.adherence).toBe(1);
  });

  it("a skipped day neither breaks nor extends the streak", () => {
    const s = computeStats({
      ...base,
      today: "2026-11-23",
      logs: [
        log("2026-11-20", "COMPLETED"),
        log("2026-11-21", "SKIPPED"),
        log("2026-11-22", "COMPLETED"),
        log("2026-11-23", "COMPLETED"),
      ],
    });
    expect(s.currentStreak).toBe(3);
  });

  it("a missed past day breaks the current streak but keeps the best", () => {
    const s = computeStats({
      ...base,
      today: "2026-11-25",
      logs: [
        log("2026-11-20", "COMPLETED"),
        log("2026-11-21", "COMPLETED"),
        log("2026-11-22", "COMPLETED"),
        log("2026-11-24", "COMPLETED"),
      ],
    });
    // 23 missed
    expect(s).toMatchObject({ bestStreak: 3, currentStreak: 1 });
  });

  it("today with no log is pending: it neither breaks the streak nor counts as eligible", () => {
    const s = computeStats({
      ...base,
      today: "2026-11-22",
      logs: [log("2026-11-20", "COMPLETED"), log("2026-11-21", "COMPLETED")],
    });
    expect(s).toMatchObject({ eligible: 2, completed: 2, currentStreak: 2 });
  });

  it("no eligible days gives null adherence (not 0)", () => {
    const s = computeStats({ ...base, today: "2026-11-20", logs: [] });
    expect(s.adherence).toBeNull();
    expect(s).toMatchObject({ eligible: 0, currentStreak: 0, bestStreak: 0 });
  });

  it("respects the end date and the adherence window start", () => {
    const s = computeStats({
      ...base,
      endDate: "2026-11-22",
      today: "2026-11-30",
      fromDate: "2026-11-22",
      logs: [log("2026-11-20", "COMPLETED"), log("2026-11-21", "COMPLETED"), log("2026-11-22", "COMPLETED")],
    });
    expect(s).toMatchObject({ eligible: 1, completed: 1 }); // window starts 22nd, habit ended 22nd
    expect(s.bestStreak).toBe(3); // streaks still use the full history
  });
});
