import { z } from "zod";
import { amountMinor } from "./finance";

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

const fields = z.object({
  type: z.enum(["income", "expense"]),
  accountId: uuid,
  categoryId: uuid.nullable().optional(),
  amountMinor,
  description: z.string().trim().min(1, "Required").max(200),
  /** Day of the month it is due. 29-31 mean "the last day" in shorter months. */
  dayOfMonth: z.number().int().min(1).max(31),
  /** The first month it applies to. Defaults to this month (or next, if the day has already passed). */
  startDate: isoDate.optional(),
});
export const createRecurringSchema = fields;
export const updateRecurringSchema = fields
  .omit({ type: true, startDate: true })
  .partial()
  .extend({ active: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field");
export const postRecurringSchema = z.object({
  /** The due date it is being recorded for. Guards against recording the same month twice. */
  dueDate: isoDate,
  /** Record a different amount this time (e.g. a utility bill). */
  amountMinor: amountMinor.optional(),
});
export const skipRecurringSchema = z.object({ dueDate: isoDate });
export type CreateRecurringInput = z.infer<typeof createRecurringSchema>;
export type UpdateRecurringInput = z.infer<typeof updateRecurringSchema>;
export type PostRecurringInput = z.infer<typeof postRecurringSchema>;

export interface RecurringDto {
  id: string;
  type: "income" | "expense";
  accountId: string;
  categoryId: string | null;
  amountMinor: number;
  description: string;
  dayOfMonth: number;
  /** The next date it is due (local date). */
  nextDue: string;
  active: boolean;
  /** Derived: active and nextDue is today or earlier. */
  due: boolean;
}

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const pad = (n: number) => String(n).padStart(2, "0");
const dueIn = (y: number, m: number, day: number) => `${y}-${pad(m)}-${pad(Math.min(day, daysIn(y, m)))}`;

/** First due date on or after `from` for a monthly day ("YYYY-MM-DD"). */
export function firstDueOnOrAfter(from: string, day: number): string {
  const [y, m] = from.split("-").map(Number) as [number, number];
  const here = dueIn(y, m, day);
  if (here >= from) return here;
  return m === 12 ? dueIn(y + 1, 1, day) : dueIn(y, m + 1, day);
}

/** The due date one month after `current`, keeping the chosen day (clamped in short months). */
export function nextMonthDue(current: string, day: number): string {
  const [y, m] = current.split("-").map(Number) as [number, number];
  return m === 12 ? dueIn(y + 1, 1, day) : dueIn(y, m + 1, day);
}
