import { z } from "zod";

/** Where you worked on a day. Days with no status are simply not recorded. */
export const OFFICE_STATUSES = ["OFFICE", "HOME", "LEAVE"] as const;
export type OfficeStatus = (typeof OFFICE_STATUSES)[number];

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-30")
  // Round-trip, so 2026-02-31 is rejected instead of rolling over to March.
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s), "Use a real date");

export const setOfficeDaySchema = z.object({
  date: isoDate,
  /** null clears the day. */
  status: z.enum(OFFICE_STATUSES).nullable(),
});
export type SetOfficeDayInput = z.infer<typeof setOfficeDaySchema>;

export const officeMonthQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use a month like 2026-11"),
});

export const setOfficeTargetSchema = z.object({
  perWeek: z.number().int().min(1, "At least 1 day").max(7, "At most 7 days"),
});
export type SetOfficeTargetInput = z.infer<typeof setOfficeTargetSchema>;

export interface OfficeDayDto {
  date: string;
  status: OfficeStatus;
}

export interface OfficeWeekDto {
  /** First and last day of the week (inclusive), using the user's week start. */
  start: string;
  end: string;
  office: number;
  home: number;
  leave: number;
  /** Office days reached the weekly target. */
  met: boolean;
  /** The whole week falls inside the month, so it counts towards the month's score. */
  counted: boolean;
}

export interface OfficeMonthDto {
  month: string;
  today: string;
  target: number;
  days: OfficeDayDto[];
  weeks: OfficeWeekDto[];
  summary: {
    /** Office days logged in this month. */
    officeDays: number;
    homeDays: number;
    leaveDays: number;
    /** Full weeks in the month where the target was met, out of all full weeks. */
    weeksMet: number;
    weeksCounted: number;
  };
  /** This week (containing today) so far. */
  thisWeek: { start: string; end: string; office: number; target: number };
}

export const officeYearQuerySchema = z.object({
  year: z.coerce.number().int().min(2000, "Use a year from 2000").max(2100, "Use a year up to 2100"),
});

export interface OfficeYearDto {
  year: number;
  /** Today's date in the user's timezone, so the page knows which months are still to come. */
  today: string;
  totals: { officeDays: number; homeDays: number; leaveDays: number };
  /** Always twelve entries, January first. */
  months: { month: string; office: number; home: number; leave: number }[];
}
