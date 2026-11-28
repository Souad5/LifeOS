import { describe, expect, it } from "vitest";
import { computeProgress } from "../src/modules/goals/progress";

const base = {
  manualPercent: 0,
  targetValue: null,
  currentValue: 0,
  unit: null,
  milestonesTotal: 0,
  milestonesDone: 0,
};

describe("computeProgress: exactly one method, never combined", () => {
  it("manual uses only the manual percent, ignoring milestones and measurable data", () => {
    const p = computeProgress({
      ...base,
      method: "manual",
      manualPercent: 40,
      milestonesTotal: 4,
      milestonesDone: 4,
      targetValue: 10,
      currentValue: 10,
    });
    expect(p).toEqual({ method: "manual", percent: 40, label: "40% (set manually)" });
  });

  it("milestones uses completed ÷ total and ignores the manual percent", () => {
    const p = computeProgress({
      ...base,
      method: "milestones",
      manualPercent: 90,
      milestonesTotal: 5,
      milestonesDone: 3,
    });
    expect(p).toEqual({ method: "milestones", percent: 60, label: "3 of 5 milestones" });
  });

  it("milestones with none defined is null (not 0%) and says so", () => {
    const p = computeProgress({ ...base, method: "milestones" });
    expect(p.percent).toBeNull();
    expect(p.label).toBe("No milestones yet");
  });

  it("measurable uses current ÷ target, rounded, and caps at 100%", () => {
    expect(
      computeProgress({ ...base, method: "measurable", targetValue: 3, currentValue: 1, unit: "kg" }),
    ).toEqual({ method: "measurable", percent: 33, label: "1 of 3 kg" });
    expect(
      computeProgress({ ...base, method: "measurable", targetValue: 10, currentValue: 25, unit: null })
        .percent,
    ).toBe(100);
  });

  it("measurable without a target is null", () => {
    expect(computeProgress({ ...base, method: "measurable" }).percent).toBeNull();
  });
});
