import type { CalendarDto, CalendarTaskDto, EventDto } from "@lifeos/shared";
import { todayIn, toWallTime, zonedToInstant } from "./tz";

export { toWallTime, zonedToInstant };

const DAY = 86_400_000;
const ms = (date: string) => Date.parse(`${date}T00:00:00Z`);
const iso = (n: number) => new Date(n).toISOString().slice(0, 10);

export const addDays = (date: string, n: number) => iso(ms(date) + n * DAY);
export const dayOfWeek = (date: string) => new Date(ms(date)).getUTCDay(); // 0 = Sunday

/** The 7 dates of the week containing `date`, starting on `weekStartsOn` (0 = Sun … 6 = Sat). */
export function weekDates(date: string, weekStartsOn: number): string[] {
  const offset = (dayOfWeek(date) - weekStartsOn + 7) % 7;
  const first = addDays(date, -offset);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

export interface GridDay {
  date: string;
  inMonth: boolean;
}

/** Whole weeks covering `month` ("YYYY-MM"), with days outside the month flagged. */
export function monthGrid(month: string, weekStartsOn: number): GridDay[][] {
  const first = `${month}-01`;
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const start = weekDates(first, weekStartsOn)[0]!;
  const end = weekDates(last, weekStartsOn)[6]!;
  const weeks: GridDay[][] = [];
  for (let d = start; d <= end; d = addDays(d, 7)) {
    weeks.push(
      Array.from({ length: 7 }, (_, i) => ({
        date: addDays(d, i),
        inMonth: addDays(d, i).startsWith(month),
      })),
    );
  }
  return weeks;
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Local dates an event appears on. A timed event ending exactly at midnight does not spill into the next day. */
export function eventDates(e: EventDto, tz: string): string[] {
  let from: string;
  let to: string;
  if (e.allDay) {
    from = e.startDate!;
    to = e.endDate ?? e.startDate!;
  } else {
    from = todayIn(tz, new Date(e.startsAt!));
    to = todayIn(tz, new Date(Date.parse(e.endsAt!) - 1));
    if (to < from) to = from;
  }
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export type PlacedTask = CalendarTaskDto & { at: "scheduled" | "due"; time: string };
export interface DayItems {
  events: EventDto[];
  tasks: PlacedTask[];
}

/** Buckets a calendar response into local days, one entry per day in the range (empty days included). */
export function groupByDate(cal: CalendarDto, tz: string): Map<string, DayItems> {
  const out = new Map<string, DayItems>();
  for (let d = cal.range.from; d <= cal.range.to; d = addDays(d, 1)) out.set(d, { events: [], tasks: [] });

  for (const e of cal.events) for (const d of eventDates(e, tz)) out.get(d)?.events.push(e);
  for (const items of out.values()) {
    items.events.sort(
      (a, b) =>
        Number(b.allDay) - Number(a.allDay) ||
        (a.startsAt ?? "").localeCompare(b.startsAt ?? "") ||
        a.title.localeCompare(b.title),
    );
  }

  for (const t of cal.tasks) {
    const sDay = t.scheduledStartAt ? todayIn(tz, new Date(t.scheduledStartAt)) : null;
    const dDay = t.dueAt ? todayIn(tz, new Date(t.dueAt)) : null;
    if (sDay && out.has(sDay))
      out.get(sDay)!.tasks.push({ ...t, at: "scheduled", time: t.scheduledStartAt! });
    if (dDay && dDay !== sDay && out.has(dDay))
      out.get(dDay)!.tasks.push({ ...t, at: "due", time: t.dueAt! });
  }
  for (const items of out.values())
    items.tasks.sort((a, b) => a.time.localeCompare(b.time) || a.title.localeCompare(b.title));
  return out;
}
