import { describe, expect, it } from "vitest";
import {
  createProjectSchema,
  createTaskSchema,
  listTasksQuerySchema,
  recurrenceRuleSchema,
} from "./planning";

describe("task schemas", () => {
  it("trims titles and rejects whitespace-only", () => {
    expect(createTaskSchema.parse({ title: "  Pay rent  " }).title).toBe("Pay rent");
    expect(createTaskSchema.safeParse({ title: "   " }).success).toBe(false);
  });

  it("rejects scheduledEndAt <= scheduledStartAt", () => {
    const base = { title: "x", scheduledStartAt: "2026-11-27T04:00:00.000Z" };
    expect(createTaskSchema.safeParse({ ...base, scheduledEndAt: "2026-11-27T04:00:00.000Z" }).success).toBe(
      false,
    );
    expect(createTaskSchema.safeParse({ ...base, scheduledEndAt: "2026-11-27T05:00:00.000Z" }).success).toBe(
      true,
    );
  });

  it("allows dueAt earlier than scheduledStartAt", () => {
    expect(
      createTaskSchema.safeParse({
        title: "x",
        dueAt: "2026-11-26T00:00:00.000Z",
        scheduledStartAt: "2026-11-27T04:00:00.000Z",
      }).success,
    ).toBe(true);
  });

  it("clamps list limit: 101 is rejected, default 50", () => {
    expect(listTasksQuerySchema.parse({}).limit).toBe(50);
    expect(listTasksQuerySchema.safeParse({ limit: "101" }).success).toBe(false);
    expect(listTasksQuerySchema.parse({ limit: "100" }).limit).toBe(100);
  });

  it("rejects target date before start date on projects", () => {
    expect(
      createProjectSchema.safeParse({ name: "p", startDate: "2026-12-01", targetDate: "2026-11-01" }).success,
    ).toBe(false);
  });
});

describe("recurrenceRuleSchema", () => {
  it("accepts weekdays rule [1,3,5] with until", () => {
    expect(
      recurrenceRuleSchema.safeParse({ kind: "weekdays", days: [1, 3, 5], until: "2027-01-01" }).success,
    ).toBe(true);
  });

  it("rejects rule with both until and count", () => {
    expect(recurrenceRuleSchema.safeParse({ kind: "daily", until: "2027-01-01", count: 3 }).success).toBe(
      false,
    );
  });

  it("rejects every_n_days n=0 and monthly_day 32", () => {
    expect(recurrenceRuleSchema.safeParse({ kind: "every_n_days", n: 0 }).success).toBe(false);
    expect(recurrenceRuleSchema.safeParse({ kind: "monthly_day", day: 32 }).success).toBe(false);
  });

  it("rejects unknown rule kind", () => {
    expect(recurrenceRuleSchema.safeParse({ kind: "yearly" }).success).toBe(false);
  });
});
