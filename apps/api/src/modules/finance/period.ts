import { occurrenceInstant } from "../tasks/recurrence";
import { addDays } from "../tasks/series";

/** [start, end) of a calendar month (YYYY-MM) in the user's time zone. */
export function monthRange(month: string, tz: string): { start: Date; end: Date } {
  const first = `${month}-01`;
  const next = addDays(addDays(first, 31).slice(0, 8) + "01", 0); // first day of the next month
  return { start: occurrenceInstant(first, "00:00", tz), end: occurrenceInstant(next, "00:00", tz) };
}
