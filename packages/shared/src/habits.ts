import { z } from "zod";

export const HABIT_TRACKING = ["yes_no", "quantity", "duration"] as const;
export const HABIT_STATUSES = ["active", "paused", "archived"] as const;
export type HabitTracking = (typeof HABIT_TRACKING)[number];
export type HabitStatus = (typeof HABIT_STATUSES)[number];
export type HabitLogStatus = "completed" | "skipped" | "incomplete";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const title = z.string().trim().min(1, "Required").max(200);

export const habitScheduleSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("daily") }),
  z.object({ kind: z.literal("weekdays"), days: z.array(z.number().int().min(0).max(6)).min(1).max(7) }),
  z.object({ kind: z.literal("every_n_days"), n: z.number().int().min(2).max(365) }),
]);
export type HabitSchedule = z.infer<typeof habitScheduleSchema>;

const habitFields = z.object({
  title,
  description: z.string().trim().max(5000).nullable().optional(),
  trackingType: z.enum(HABIT_TRACKING).optional(),
  /** Daily goal for quantity/duration habits (non-negative whole number). */
  targetValue: z.number().int().min(1).max(1_000_000).nullable().optional(),
  unit: z.string().trim().min(1).max(30).nullable().optional(),
  schedule: habitScheduleSchema.optional(),
  startDate: isoDate.optional(),
  endDate: isoDate.nullable().optional(),
  status: z.enum(HABIT_STATUSES).optional(),
});
const order = (v: { startDate?: string; endDate?: string | null }) =>
  !v.startDate || !v.endDate || v.endDate >= v.startDate;
const ORDER = { message: "End date can't be before the start date", path: ["endDate"] };

export const createHabitSchema = habitFields.refine(order, ORDER);
export const updateHabitSchema = habitFields
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field")
  .refine(order, ORDER);
export type CreateHabitInput = z.infer<typeof createHabitSchema>;
export type UpdateHabitInput = z.infer<typeof updateHabitSchema>;

/** Check in (or correct) a day. `value` is for quantity/duration habits. */
export const logHabitSchema = z.object({
  status: z.enum(["completed", "skipped"]).optional(),
  value: z.number().int().min(0).max(1_000_000).optional(),
  note: z.string().trim().max(1000).nullable().optional(),
});
export type LogHabitInput = z.infer<typeof logHabitSchema>;

export const listHabitsQuerySchema = z.object({
  includeArchived: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});
export const logsQuerySchema = z.object({ from: isoDate, to: isoDate });
export const dateParamSchema = isoDate;

export interface HabitLogDto {
  date: string;
  status: HabitLogStatus;
  value: number | null;
  note: string | null;
}
export interface HabitStatsDto {
  eligible: number;
  completed: number;
  skipped: number;
  missed: number;
  /** completed ÷ eligible over the last 30 days; null when nothing was eligible. */
  adherence: number | null;
  currentStreak: number;
  bestStreak: number;
}
export interface HabitDto {
  id: string;
  title: string;
  description: string | null;
  trackingType: HabitTracking;
  targetValue: number | null;
  unit: string | null;
  schedule: HabitSchedule;
  startDate: string;
  endDate: string | null;
  status: HabitStatus;
  todayScheduled: boolean;
  todayLog: HabitLogDto | null;
  stats: HabitStatsDto;
  /** Last 7 days, oldest first. `status` null = no log. */
  recent: { date: string; scheduled: boolean; status: HabitLogStatus | null }[];
}
