import type { GoalMethod, GoalProgressDto } from "@lifeos/shared";

/**
 * A goal has exactly one progress method (docs/rules.md); the other methods' data is ignored, never
 * blended in. `percent` is null when there is nothing to measure yet, so the UI never shows a fake 0%.
 */
export function computeProgress(g: {
  method: GoalMethod;
  manualPercent: number;
  targetValue: number | null;
  currentValue: number;
  unit: string | null;
  milestonesTotal: number;
  milestonesDone: number;
}): GoalProgressDto {
  switch (g.method) {
    case "manual":
      return { method: "manual", percent: g.manualPercent, label: `${g.manualPercent}% (set manually)` };
    case "milestones":
      if (g.milestonesTotal === 0) return { method: "milestones", percent: null, label: "No milestones yet" };
      return {
        method: "milestones",
        percent: Math.round((g.milestonesDone / g.milestonesTotal) * 100),
        label: `${g.milestonesDone} of ${g.milestonesTotal} milestones`,
      };
    case "measurable": {
      if (!g.targetValue) return { method: "measurable", percent: null, label: "No target set" };
      const percent = Math.min(100, Math.round((g.currentValue / g.targetValue) * 100));
      return {
        method: "measurable",
        percent,
        label: `${g.currentValue} of ${g.targetValue}${g.unit ? ` ${g.unit}` : ""}`,
      };
    }
  }
}
