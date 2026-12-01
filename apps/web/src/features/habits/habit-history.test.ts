import type { HabitSchedule } from "@lifeos/shared";
import { describe, expect, it } from "vitest";
import { isScheduledOn } from "./habit-history";

describe("isScheduledOn", () => {
  it("never schedules a day before the start date", () => {
    expect(isScheduledOn({ kind: "daily" }, "2026-11-30", "2026-12-01")).toBe(false);
  });

  it("follows selected weekdays (0 = Sunday)", () => {
    // 2026-12-06 is a Sunday, 2026-12-07 a Monday.
    const s: HabitSchedule = { kind: "weekdays", days: [0] };
    expect(isScheduledOn(s, "2026-12-06", "2026-11-01")).toBe(true);
    expect(isScheduledOn(s, "2026-12-07", "2026-11-01")).toBe(false);
  });

  it("counts every N days from the start date", () => {
    const s: HabitSchedule = { kind: "every_n_days", n: 3 };
    expect(isScheduledOn(s, "2026-11-01", "2026-11-01")).toBe(true);
    expect(isScheduledOn(s, "2026-11-02", "2026-11-01")).toBe(false);
    expect(isScheduledOn(s, "2026-11-04", "2026-11-01")).toBe(true);
  });
});
