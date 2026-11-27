import { z } from "zod";
import type { HolidayDto } from "./holidays";
import { TIME_ZONES_VALIDATOR } from "./settings";

const isoInstant = z.string().datetime();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const title = z.string().trim().min(1, "Required").max(200);

const eventFields = z.object({
  title,
  description: z.string().trim().max(5000).nullable().optional(),
  location: z.string().trim().max(200).nullable().optional(),
  allDay: z.boolean().optional(),
  /** Timed events: UTC instants. */
  startsAt: isoInstant.optional(),
  endsAt: isoInstant.optional(),
  /** All-day events: local calendar dates, inclusive. They never shift with time zones. */
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
  timezone: z.string().refine(TIME_ZONES_VALIDATOR, "Unknown IANA time zone").optional(),
});

/** The one place the scheduling rules live: end after start unless all-day; all-day needs dates. */
export function checkEventShape(v: {
  allDay?: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
  startDate?: string | null;
  endDate?: string | null;
}): { path: string; message: string } | null {
  if (v.allDay) {
    if (!v.startDate) return { path: "startDate", message: "Choose a date" };
    if (v.endDate && v.endDate < v.startDate)
      return { path: "endDate", message: "End date can't be before the start date" };
    return null;
  }
  if (!v.startsAt) return { path: "startsAt", message: "Choose a start time" };
  if (!v.endsAt) return { path: "endsAt", message: "Choose an end time" };
  if (v.endsAt <= v.startsAt) return { path: "endsAt", message: "End must be after the start" };
  return null;
}

export const createEventSchema = eventFields.superRefine((v, ctx) => {
  const problem = checkEventShape(v);
  if (problem) ctx.addIssue({ code: "custom", path: [problem.path], message: problem.message });
});
export const updateEventSchema = eventFields
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field");
export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;

export const MAX_RANGE_DAYS = 93;
export const calendarQuerySchema = z
  .object({ from: isoDate, to: isoDate })
  .refine((v) => v.to >= v.from, { message: "End of range is before the start", path: ["to"] })
  .refine((v) => (Date.parse(v.to) - Date.parse(v.from)) / 86_400_000 < MAX_RANGE_DAYS, {
    message: `Ranges are limited to ${MAX_RANGE_DAYS} days`,
    path: ["to"],
  });

export interface EventDto {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  allDay: boolean;
  startsAt: string | null;
  endsAt: string | null;
  startDate: string | null;
  endDate: string | null;
  timezone: string;
}
/** Returned when saving a timed event: other events it overlaps. A warning, never a rejection. */
export interface EventSavedDto extends EventDto {
  overlaps: { id: string; title: string }[];
}
export interface CalendarTaskDto {
  id: string;
  title: string;
  status: "todo" | "in_progress" | "completed" | "cancelled";
  priority: "low" | "medium" | "high" | "urgent";
  dueAt: string | null;
  scheduledStartAt: string | null;
  scheduledEndAt: string | null;
  overdue: boolean;
}
export interface CalendarDto {
  range: { from: string; to: string; timezone: string; startInstant: string; endInstant: string };
  events: EventDto[];
  tasks: CalendarTaskDto[];
  /** Public holidays inside the range. */
  holidays: HolidayDto[];
}
