import { TZDate } from "@date-fns/tz";
import type { RecurrenceRule } from "@lifeos/shared";

const DAY_MS = 86_400_000;
const toDay = (iso: string): number => Date.parse(`${iso}T00:00:00.000Z`);
const toIso = (day: number): string => new Date(day).toISOString().slice(0, 10);
const daysInMonth = (y: number, m0: number): number => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();

function matches(rule: RecurrenceRule, day: number, start: number): boolean {
  const d = new Date(day);
  switch (rule.kind) {
    case "daily":
      return true;
    case "every_n_days":
      return Math.round((day - start) / DAY_MS) % rule.n === 0;
    case "weekdays":
      return rule.days.includes(d.getUTCDay());
    case "monthly_day":
      return d.getUTCDate() === Math.min(rule.day, daysInMonth(d.getUTCFullYear(), d.getUTCMonth()));
  }
}

/**
 * Occurrence dates (YYYY-MM-DD, ascending) of `rule` within [fromDate, throughDate].
 * Always walks from `startDate` so `count` means "the first N occurrences of the series",
 * no matter which window is asked for. Pure: no time zones involved.
 */
export function expandOccurrences(opts: {
  rule: RecurrenceRule;
  startDate: string;
  fromDate: string;
  throughDate: string;
}): string[] {
  const { rule } = opts;
  const start = toDay(opts.startDate);
  const from = toDay(opts.fromDate);
  const hardEnd = Math.min(toDay(opts.throughDate), rule.until ? toDay(rule.until) : Infinity);
  const out: string[] = [];
  let seen = 0;
  for (let day = start; day <= hardEnd; day += DAY_MS) {
    if (!matches(rule, day, start)) continue;
    seen += 1;
    if (rule.count && seen > rule.count) break;
    if (day >= from) out.push(toIso(day));
  }
  return out;
}

/** The UTC instant at which `localTime` (HH:mm) occurs on `date` in `timezone`. */
export function occurrenceInstant(date: string, localTime: string, timezone: string): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const [hh, mm] = localTime.split(":").map(Number) as [number, number];
  return new Date(new TZDate(y, m - 1, d, hh, mm, 0, timezone).getTime());
}
