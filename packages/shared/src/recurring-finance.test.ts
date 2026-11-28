import { describe, expect, it } from "vitest";
import { createRecurringSchema, firstDueOnOrAfter, nextMonthDue } from "./recurring-finance";

describe("monthly due dates", () => {
  it("picks this month if the day has not passed, otherwise next month", () => {
    expect(firstDueOnOrAfter("2026-11-27", 28)).toBe("2026-11-28");
    expect(firstDueOnOrAfter("2026-11-28", 28)).toBe("2026-11-28");
    expect(firstDueOnOrAfter("2026-11-29", 28)).toBe("2026-12-28");
    expect(firstDueOnOrAfter("2026-12-20", 5)).toBe("2027-01-05");
  });
  it("moves one month ahead, clamping 29-31 to the last day and recovering afterwards", () => {
    expect(nextMonthDue("2026-01-31", 31)).toBe("2026-02-28");
    expect(nextMonthDue("2026-02-28", 31)).toBe("2026-03-31");
    expect(nextMonthDue("2028-01-30", 30)).toBe("2028-02-29");
    expect(nextMonthDue("2026-12-15", 15)).toBe("2027-01-15");
  });
  it("validates the template", () => {
    const ok = {
      type: "expense",
      accountId: "11111111-1111-4111-8111-111111111111",
      amountMinor: 1500000,
      description: "House rent",
      dayOfMonth: 5,
    };
    expect(createRecurringSchema.safeParse(ok).success).toBe(true);
    expect(createRecurringSchema.safeParse({ ...ok, dayOfMonth: 32 }).success).toBe(false);
    expect(createRecurringSchema.safeParse({ ...ok, amountMinor: 0 }).success).toBe(false);
    expect(createRecurringSchema.safeParse({ ...ok, type: "refund" }).success).toBe(false);
    expect(createRecurringSchema.safeParse({ ...ok, description: " " }).success).toBe(false);
  });
});
