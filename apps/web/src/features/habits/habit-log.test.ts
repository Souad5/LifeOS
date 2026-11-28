import type { HabitDto } from "@lifeos/shared";
import { describe, expect, it } from "vitest";
import { withLog } from "./habit-log";

const habit = (over: Partial<HabitDto> = {}): HabitDto => ({
  id: "h1",
  title: "Read",
  description: null,
  trackingType: "yes_no",
  targetValue: null,
  unit: null,
  schedule: { kind: "daily" },
  startDate: "2026-11-01",
  endDate: null,
  status: "active",
  todayScheduled: true,
  todayLog: null,
  stats: {
    eligible: 0,
    completed: 0,
    skipped: 0,
    missed: 0,
    adherence: null,
    currentStreak: 0,
    bestStreak: 0,
  },
  recent: [
    { date: "2026-11-26", scheduled: true, status: null },
    { date: "2026-11-27", scheduled: true, status: null },
  ],
  ...over,
});

describe("withLog", () => {
  it("completes a yes/no habit for today, in today's log and the week strip", () => {
    const h = withLog(habit(), "2026-11-27", { status: "completed" });
    expect(h.todayLog).toEqual({ date: "2026-11-27", status: "completed", value: null, note: null });
    expect(h.recent[1]!.status).toBe("completed");
    expect(h.recent[0]!.status).toBeNull();
  });
  it("a counted habit is 'incomplete' until it reaches its goal, then 'completed'", () => {
    const g = habit({ trackingType: "quantity", targetValue: 5 });
    expect(withLog(g, "2026-11-27", { value: 3 }).todayLog).toMatchObject({ status: "incomplete", value: 3 });
    expect(withLog(g, "2026-11-27", { value: 5 }).todayLog).toMatchObject({ status: "completed", value: 5 });
  });
  it("without a goal, any amount above zero counts as done", () => {
    const g = habit({ trackingType: "duration" });
    expect(withLog(g, "2026-11-27", { value: 0 }).todayLog?.status).toBe("incomplete");
    expect(withLog(g, "2026-11-27", { value: 10 }).todayLog?.status).toBe("completed");
  });
  it("keeps the prayer note, and skipping records no amount", () => {
    expect(
      withLog(habit({ trackingType: "quantity", targetValue: 5 }), "2026-11-27", {
        value: 2,
        note: "Fajr,Asr",
      }).todayLog?.note,
    ).toBe("Fajr,Asr");
    expect(withLog(habit(), "2026-11-27", { status: "skipped" }).todayLog).toMatchObject({
      status: "skipped",
      value: null,
    });
  });
  it("a past day changes only the week strip, not today's log", () => {
    const h = withLog(habit(), "2026-11-26", { status: "completed" });
    expect(h.todayLog).toBeNull();
    expect(h.recent[0]!.status).toBe("completed");
  });
  it("removing a check-in clears it", () => {
    const done = withLog(habit(), "2026-11-27", { status: "completed" });
    const h = withLog(done, "2026-11-27", null);
    expect(h.todayLog).toBeNull();
    expect(h.recent[1]!.status).toBeNull();
  });
});
