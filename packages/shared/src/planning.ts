import { z } from "zod";
import { TIME_ZONES_VALIDATOR } from "./settings";

export const TASK_STATUSES = ["todo", "in_progress", "completed", "cancelled"] as const;
export const TASK_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export const PROJECT_STATUSES = ["active", "paused", "completed", "archived"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

const title = (max = 200) => z.string().trim().min(1, "Required").max(max);
const longText = z.string().trim().max(5000);
const isoInstant = z.string().datetime();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const localTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm");
const uuid = z.string().uuid();

// ---- Recurrence -----------------------------------------------------------------------
const ending = { until: isoDate.optional(), count: z.number().int().min(1).max(1000).optional() };
const noBothEndings = (v: { until?: string; count?: number }) => !(v.until && v.count);
const BOTH = "Use either an end date or a count, not both";

export const recurrenceRuleSchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("daily"), ...ending }),
    z.object({ kind: z.literal("every_n_days"), n: z.number().int().min(1).max(365), ...ending }),
    z.object({
      kind: z.literal("weekdays"),
      days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
      ...ending,
    }),
    z.object({ kind: z.literal("monthly_day"), day: z.number().int().min(1).max(31), ...ending }),
  ])
  .refine(noBothEndings, BOTH);
export type RecurrenceRule = z.infer<typeof recurrenceRuleSchema>;

export const taskRecurrenceSchema = z.object({
  rule: recurrenceRuleSchema,
  timezone: z.string().refine(TIME_ZONES_VALIDATOR, "Unknown IANA time zone").optional(),
  localTime,
  startDate: isoDate.optional(),
});
export type TaskRecurrenceInput = z.infer<typeof taskRecurrenceSchema>;

export const taskScopeSchema = z.enum(["this", "future", "series"]);
export type TaskScope = z.infer<typeof taskScopeSchema>;

// ---- Categories ------------------------------------------------------------------------
export const createCategorySchema = z.object({ name: title(60) });
export const updateCategorySchema = createCategorySchema;

// ---- Projects --------------------------------------------------------------------------
const projectFields = z.object({
  name: title(),
  description: longText.nullable().optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
  startDate: isoDate.nullable().optional(),
  targetDate: isoDate.nullable().optional(),
});
const projectDates = (v: { startDate?: string | null; targetDate?: string | null }) =>
  !v.startDate || !v.targetDate || v.targetDate >= v.startDate;
const DATE_ORDER = { message: "Target date can't be before the start date", path: ["targetDate"] };

export const createProjectSchema = projectFields.refine(projectDates, DATE_ORDER);
export const updateProjectSchema = projectFields
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field")
  .refine(projectDates, DATE_ORDER);

const limit = z.coerce.number().int().min(1).max(100).default(50);

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

export const listProjectsQuerySchema = z.object({
  limit,
  cursor: uuid.optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
});
export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>;

// ---- Tasks -----------------------------------------------------------------------------
export const taskTitleSchema = title();

const taskFields = z.object({
  title: taskTitleSchema,
  description: longText.nullable().optional(),
  notes: longText.nullable().optional(),
  status: z.enum(["todo", "in_progress"]).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  categoryId: uuid.nullable().optional(),
  projectId: uuid.nullable().optional(),
  goalId: uuid.nullable().optional(),
  dueAt: isoInstant.nullable().optional(),
  scheduledStartAt: isoInstant.nullable().optional(),
  scheduledEndAt: isoInstant.nullable().optional(),
  estimatedMinutes: z.number().int().min(0).max(100_000).nullable().optional(),
  actualMinutes: z.number().int().min(0).max(100_000).nullable().optional(),
});
const scheduleOrder = (v: { scheduledStartAt?: string | null; scheduledEndAt?: string | null }) =>
  !v.scheduledStartAt || !v.scheduledEndAt || v.scheduledEndAt > v.scheduledStartAt;
const SCHEDULE_ORDER = { message: "End must be after the start", path: ["scheduledEndAt"] };

export const createTaskSchema = taskFields
  .extend({ recurrence: taskRecurrenceSchema.optional() })
  .refine(scheduleOrder, SCHEDULE_ORDER);
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = taskFields
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field")
  .refine(scheduleOrder, SCHEDULE_ORDER);
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const TASK_SORTS = ["dueAt", "priority", "createdAt", "title"] as const;
const sortField = z.enum(TASK_SORTS.flatMap((s) => [s, `-${s}`]) as [string, ...string[]]);

export const listTasksQuerySchema = z.object({
  limit,
  cursor: uuid.optional(),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  projectId: uuid.optional(),
  categoryId: uuid.optional(),
  goalId: uuid.optional(),
  dueFrom: isoInstant.optional(),
  dueTo: isoInstant.optional(),
  /** Show each repeating task once (its next open occurrence) instead of every occurrence. */
  groupRepeats: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  overdue: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  q: z.string().trim().max(200).optional(),
  sort: sortField.optional(),
});
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;

// ---- DTOs ------------------------------------------------------------------------------
export interface CategoryDto {
  id: string;
  name: string;
}
export interface ProjectDto {
  id: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  startDate: string | null;
  targetDate: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface TaskDto {
  id: string;
  title: string;
  description: string | null;
  notes: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  categoryId: string | null;
  projectId: string | null;
  goalId: string | null;
  dueAt: string | null;
  scheduledStartAt: string | null;
  scheduledEndAt: string | null;
  estimatedMinutes: number | null;
  actualMinutes: number | null;
  completedAt: string | null;
  seriesId: string | null;
  occurrenceDate: string | null;
  /** Plain-language repeat rule, e.g. "Weekdays at 09:30". Only set on list results for repeating tasks. */
  seriesSummary: string | null;
  /** Derived: open and past due. Never stored. */
  overdue: boolean;
  createdAt: string;
  updatedAt: string;
}

const ORDINAL = (n: number) => {
  const rest = n % 100;
  if (rest >= 11 && rest <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
};
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A repeat rule in plain words, e.g. "Weekdays at 09:30". */
export function describeRecurrence(rule: RecurrenceRule, localTime: string): string {
  let base: string;
  if (rule.kind === "daily") base = "Every day";
  else if (rule.kind === "every_n_days") base = `Every ${rule.n} days`;
  else if (rule.kind === "monthly_day") base = `Monthly on the ${ORDINAL(rule.day)}`;
  else {
    const days = [...new Set(rule.days)].sort((a, b) => a - b);
    if (days.length === 7) base = "Every day";
    else if (days.join() === "1,2,3,4,5") base = "Weekdays";
    else
      base = days
        .map((d) => DAY_NAMES[d])
        .sort((a, b) => DAY_NAMES.indexOf(a!) - DAY_NAMES.indexOf(b!))
        .join(", ");
  }
  let end = "";
  if (rule.until) {
    const [y, m, d] = rule.until.split("-").map(Number) as [number, number, number];
    end = `, until ${d} ${MONTHS[m - 1]} ${y}`;
  } else if (rule.count) end = `, ${rule.count} times`;
  return `${base} at ${localTime}${end}`;
}
