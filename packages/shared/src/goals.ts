import { z } from "zod";
import { TASK_PRIORITIES } from "./planning";

export const GOAL_CATEGORIES = ["career", "financial", "learning", "wellness", "personal", "custom"] as const;
export const GOAL_STATUSES = ["not_started", "in_progress", "completed", "paused", "cancelled"] as const;
export const GOAL_METHODS = ["manual", "milestones", "measurable"] as const;
export type GoalCategory = (typeof GOAL_CATEGORIES)[number];
export type GoalStatus = (typeof GOAL_STATUSES)[number];
export type GoalMethod = (typeof GOAL_METHODS)[number];

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const title = z.string().trim().min(1, "Required").max(200);
const whole = (max = 1_000_000_000) => z.number().int().min(0).max(max);

const goalFields = z.object({
  title,
  description: z.string().trim().max(5000).nullable().optional(),
  notes: z.string().trim().max(5000).nullable().optional(),
  category: z.enum(GOAL_CATEGORIES).optional(),
  customCategory: z.string().trim().min(1).max(40).nullable().optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  status: z.enum(GOAL_STATUSES).optional(),
  targetDate: isoDate.nullable().optional(),
  /** Exactly one way of measuring progress. Methods are never combined. */
  progressMethod: z.enum(GOAL_METHODS).optional(),
  manualPercent: whole(100).optional(),
  targetValue: z.number().int().min(1).max(1_000_000_000).nullable().optional(),
  currentValue: whole().optional(),
  unit: z.string().trim().min(1).max(30).nullable().optional(),
});

type Cross = {
  category?: string;
  customCategory?: string | null;
  progressMethod?: string;
  targetValue?: number | null;
};
const customNeedsName = (v: Cross) => v.category !== "custom" || !!v.customCategory;
const measurableNeedsTarget = (v: Cross) => v.progressMethod !== "measurable" || !!v.targetValue;

export const createGoalSchema = goalFields
  .refine(customNeedsName, { message: "Name your custom category", path: ["customCategory"] })
  .refine(measurableNeedsTarget, { message: "Set a target for a measurable goal", path: ["targetValue"] });
export const updateGoalSchema = goalFields
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field");
export type CreateGoalInput = z.infer<typeof createGoalSchema>;
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;

export const createMilestoneSchema = z.object({
  title,
  dueDate: isoDate.nullable().optional(),
});
export const updateMilestoneSchema = z
  .object({
    title: title.optional(),
    dueDate: isoDate.nullable().optional(),
    status: z.enum(["open", "completed"]).optional(),
    sortOrder: whole(100_000).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field");

const uuid = z.string().uuid();
export const listGoalsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: uuid.optional(),
  status: z.enum(GOAL_STATUSES).optional(),
  category: z.enum(GOAL_CATEGORIES).optional(),
});
export type ListGoalsQuery = z.infer<typeof listGoalsQuerySchema>;

export interface MilestoneDto {
  id: string;
  title: string;
  dueDate: string | null;
  status: "open" | "completed";
  completedAt: string | null;
  sortOrder: number;
}
/** How far along a goal is, by its one chosen method. percent is null when there is nothing to measure yet. */
export interface GoalProgressDto {
  method: GoalMethod;
  percent: number | null;
  /** Human-readable basis, e.g. "3 of 5 milestones". */
  label: string;
}
export interface GoalDto {
  id: string;
  title: string;
  description: string | null;
  notes: string | null;
  category: GoalCategory;
  customCategory: string | null;
  priority: "low" | "medium" | "high" | "urgent";
  status: GoalStatus;
  targetDate: string | null;
  completedAt: string | null;
  progressMethod: GoalMethod;
  manualPercent: number;
  targetValue: number | null;
  currentValue: number;
  unit: string | null;
  progress: GoalProgressDto;
  milestones: MilestoneDto[];
  linkedTasks: { open: number; completed: number };
  /** Nearest-due open linked task, else the first open milestone. */
  nextAction: { kind: "task" | "milestone"; id: string; title: string; due: string | null } | null;
  createdAt: string;
  updatedAt: string;
}
