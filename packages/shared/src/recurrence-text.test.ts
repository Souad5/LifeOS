import { describe, expect, it } from "vitest";
import { describeRecurrence } from "./planning";

describe("describeRecurrence", () => {
  it.each([
    [{ kind: "daily" }, "09:00", "Every day at 09:00"],
    [{ kind: "every_n_days", n: 3 }, "18:30", "Every 3 days at 18:30"],
    [{ kind: "weekdays", days: [1, 2, 3, 4, 5] }, "09:30", "Weekdays at 09:30"],
    [{ kind: "weekdays", days: [0, 1, 2, 3, 4, 5, 6] }, "08:00", "Every day at 08:00"],
    [{ kind: "weekdays", days: [5, 1, 3] }, "07:15", "Mon, Wed, Fri at 07:15"],
    [{ kind: "monthly_day", day: 5 }, "10:00", "Monthly on the 5th at 10:00"],
    [{ kind: "monthly_day", day: 1 }, "10:00", "Monthly on the 1st at 10:00"],
    [{ kind: "monthly_day", day: 22 }, "10:00", "Monthly on the 22nd at 10:00"],
    [{ kind: "monthly_day", day: 13 }, "10:00", "Monthly on the 13th at 10:00"],
  ] as const)("%j %s -> %s", (rule, time, text) =>
    expect(describeRecurrence(rule as never, time)).toBe(text),
  );

  it("mentions an end", () => {
    expect(describeRecurrence({ kind: "daily", until: "2027-01-31" }, "09:00")).toBe(
      "Every day at 09:00, until 31 Jan 2027",
    );
    expect(describeRecurrence({ kind: "daily", count: 5 }, "09:00")).toBe("Every day at 09:00, 5 times");
  });
});
