import type {
  OfficeYearDto,
  OfficeDayDto,
  OfficeMonthDto,
  OfficeStatus,
  OfficeWeekDto,
  SetOfficeDayInput,
} from "@lifeos/shared";
import type { OfficeDay } from "@prisma/client";
import type { Db } from "../../lib/db";
import { addDays, todayIn, userTimezone } from "../tasks/series";

const DEFAULT_TARGET = 3;
const DEFAULT_WEEK_START = 6; // Saturday (matches the user preference default)

const asDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const ymd = (d: Date) => d.toISOString().slice(0, 10);
/** 0 = Sunday .. 6 = Saturday, for a YYYY-MM-DD string. */
const weekdayOf = (iso: string) => asDate(iso).getUTCDay();
const startOfWeek = (iso: string, weekStartsOn: number) =>
  addDays(iso, -((weekdayOf(iso) - weekStartsOn + 7) % 7));
const lastDayOfMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return ymd(new Date(Date.UTC(y!, m!, 0)));
};

export async function setOfficeDay(db: Db, userId: string, input: SetOfficeDayInput) {
  const date = asDate(input.date);
  if (input.status === null) {
    await db.officeDay.deleteMany({ where: { userId, date } });
    return { date: input.date, status: null };
  }
  const row = await db.officeDay.upsert({
    where: { userId_date: { userId, date } },
    create: { userId, date, status: input.status },
    update: { status: input.status },
  });
  return toDayDto(row);
}

export async function setOfficeTarget(db: Db, userId: string, perWeek: number) {
  await db.userPreferences.upsert({
    where: { userId },
    create: { userId, officeDaysPerWeek: perWeek },
    update: { officeDaysPerWeek: perWeek },
  });
  return { perWeek };
}

const toDayDto = (r: OfficeDay): OfficeDayDto => ({ date: ymd(r.date), status: r.status as OfficeStatus });

/** A month's calendar, the weekly targets it touches, and a summary. Weeks follow the user's week start. */
export async function officeMonth(db: Db, userId: string, month: string, now = new Date()): Promise<OfficeMonthDto> {
  const prefs = await db.userPreferences.findUnique({
    where: { userId },
    select: { timezone: true, weekStartsOn: true, officeDaysPerWeek: true },
  });
  const tz = prefs?.timezone ?? (await userTimezone(db, userId));
  const weekStartsOn = prefs?.weekStartsOn ?? DEFAULT_WEEK_START;
  const target = prefs?.officeDaysPerWeek ?? DEFAULT_TARGET;
  const today = todayIn(tz, now);

  const monthStart = `${month}-01`;
  const monthEnd = lastDayOfMonth(month);
  // Weeks cover the whole month, so the grid's first and last weeks are fetched too.
  const gridStart = startOfWeek(monthStart, weekStartsOn);
  const gridEnd = addDays(startOfWeek(monthEnd, weekStartsOn), 6);

  const rows = await db.officeDay.findMany({
    where: { userId, date: { gte: asDate(gridStart), lte: asDate(gridEnd) } },
    orderBy: { date: "asc" },
  });
  const byDate = new Map(rows.map((r) => [ymd(r.date), r.status as OfficeStatus]));

  const weeks: OfficeWeekDto[] = [];
  for (let start = gridStart; start <= monthEnd; start = addDays(start, 7)) {
    const end = addDays(start, 6);
    let office = 0;
    let home = 0;
    let leave = 0;
    for (let i = 0; i < 7; i++) {
      const s = byDate.get(addDays(start, i));
      if (s === "OFFICE") office++;
      else if (s === "HOME") home++;
      else if (s === "LEAVE") leave++;
    }
    weeks.push({
      start,
      end,
      office,
      home,
      leave,
      met: office >= target,
      counted: start >= monthStart && end <= monthEnd,
    });
  }

  const days: OfficeDayDto[] = rows
    .map(toDayDto)
    .filter((d) => d.date >= monthStart && d.date <= monthEnd);
  const counted = weeks.filter((w) => w.counted);
  const count = (s: OfficeStatus) => days.filter((d) => d.status === s).length;

  const thisWeekStart = startOfWeek(today, weekStartsOn);
  const thisWeekEnd = addDays(thisWeekStart, 6);
  // This week can sit outside the month being viewed, so it is counted with its own query.
  const thisWeekOffice = await db.officeDay.count({
    where: {
      userId,
      status: "OFFICE",
      date: { gte: asDate(thisWeekStart), lte: asDate(thisWeekEnd) },
    },
  });

  return {
    month,
    today,
    target,
    days,
    weeks,
    summary: {
      officeDays: count("OFFICE"),
      homeDays: count("HOME"),
      leaveDays: count("LEAVE"),
      weeksMet: counted.filter((w) => w.met).length,
      weeksCounted: counted.length,
    },
    thisWeek: { start: thisWeekStart, end: thisWeekEnd, office: thisWeekOffice, target },
  };
}

/** Office, home and leave days for each month of a calendar year, with year totals. */
export async function officeYear(db: Db, userId: string, year: number, now = new Date()): Promise<OfficeYearDto> {
  const tz = await userTimezone(db, userId);
  const rows = await db.officeDay.findMany({
    where: { userId, date: { gte: asDate(`${year}-01-01`), lte: asDate(`${year}-12-31`) } },
    select: { date: true, status: true },
  });
  const months = Array.from({ length: 12 }, (_, i) => ({
    month: `${year}-${String(i + 1).padStart(2, "0")}`,
    office: 0,
    home: 0,
    leave: 0,
  }));
  for (const r of rows) {
    const m = months[Number(ymd(r.date).slice(5, 7)) - 1]!;
    if (r.status === "OFFICE") m.office++;
    else if (r.status === "HOME") m.home++;
    else if (r.status === "LEAVE") m.leave++;
  }
  const sum = (k: "office" | "home" | "leave") => months.reduce((n, m) => n + m[k], 0);
  return {
    year,
    today: todayIn(tz, now),
    totals: { officeDays: sum("office"), homeDays: sum("home"), leaveDays: sum("leave") },
    months,
  };
}
