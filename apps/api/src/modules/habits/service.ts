import type {
  CreateHabitInput,
  HabitDto,
  HabitLogDto,
  HabitLogStatus,
  LogHabitInput,
  UpdateHabitInput,
} from "@lifeos/shared";
import type { Habit, HabitLog } from "@prisma/client";
import type { Db } from "../../lib/db";
import { AppError, notFound } from "../../lib/errors";
import { addDays, todayIn, userTimezone } from "../tasks/series";
import { computeStats, isScheduled, type LogLite, type Schedule } from "./logic";

const day = (d: Date) => d.toISOString().slice(0, 10);
const asDate = (s: string) => new Date(`${s}T00:00:00.000Z`);
const lower = <T extends string>(s: T) => s.toLowerCase() as Lowercase<T>;
const validDate = (s: string) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && day(asDate(s)) === s;
const bad = (field: string, message: string) =>
  new AppError("VALIDATION_ERROR", "Some fields are invalid", { [field]: message });

export const toLogDto = (l: HabitLog): HabitLogDto => ({
  date: day(l.localDate),
  status: lower(l.status) as HabitLogStatus,
  value: l.value,
  note: l.note,
});

export function toHabitDto(h: Habit, logs: HabitLog[], today: string): HabitDto {
  const schedule = h.schedule as Schedule;
  const start = day(h.startDate);
  const end = h.endDate ? day(h.endDate) : null;
  const lite: LogLite[] = logs.map((l) => ({ date: day(l.localDate), status: l.status }));
  const byDate = new Map(logs.map((l) => [day(l.localDate), l]));
  const stats = computeStats({
    schedule,
    startDate: start,
    endDate: end,
    logs: lite,
    today,
    fromDate: addDays(today, -29),
  });
  const todayLog = byDate.get(today);
  return {
    id: h.id,
    title: h.title,
    description: h.description,
    trackingType: lower(h.trackingType),
    targetValue: h.targetValue,
    unit: h.unit,
    schedule: schedule as HabitDto["schedule"],
    startDate: start,
    endDate: end,
    status: lower(h.status),
    todayScheduled: isScheduled(schedule, today, start) && (!end || today <= end),
    todayLog: todayLog ? toLogDto(todayLog) : null,
    stats,
    recent: Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((date) => {
      const l = byDate.get(date);
      return {
        date,
        scheduled: isScheduled(schedule, date, start) && (!end || date <= end),
        status: l ? (lower(l.status) as HabitLogStatus) : null,
      };
    }),
  };
}

async function findOwned(db: Db, userId: string, id: string): Promise<Habit> {
  const h = await db.habit.findFirst({ where: { id, userId, deletedAt: null } });
  if (!h) throw notFound("Habit");
  return h;
}

async function withLogs(db: Db, userId: string, habits: Habit[]): Promise<HabitDto[]> {
  const today = todayIn(await userTimezone(db, userId));
  const logs = await db.habitLog.findMany({ where: { userId, habitId: { in: habits.map((h) => h.id) } } });
  return habits.map((h) =>
    toHabitDto(
      h,
      logs.filter((l) => l.habitId === h.id),
      today,
    ),
  );
}

export async function listHabits(db: Db, userId: string, includeArchived = false) {
  const habits = await db.habit.findMany({
    where: { userId, deletedAt: null, ...(includeArchived ? {} : { status: { not: "ARCHIVED" } }) },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return withLogs(db, userId, habits);
}

export async function getHabit(db: Db, userId: string, id: string) {
  return (await withLogs(db, userId, [await findOwned(db, userId, id)]))[0]!;
}

export async function createHabit(
  db: Db | Parameters<Parameters<Db["$transaction"]>[0]>[0],
  userId: string,
  input: CreateHabitInput,
): Promise<HabitDto> {
  const tz = await userTimezone(db, userId);
  const tracking = input.trackingType ?? "yes_no";
  const h = await db.habit.create({
    data: {
      userId,
      title: input.title,
      description: input.description ?? null,
      trackingType: tracking.toUpperCase() as never,
      targetValue: tracking === "yes_no" ? null : (input.targetValue ?? null),
      unit: tracking === "yes_no" ? null : (input.unit ?? null),
      schedule: (input.schedule ?? { kind: "daily" }) as object,
      startDate: asDate(input.startDate ?? todayIn(tz)),
      endDate: input.endDate ? asDate(input.endDate) : null,
      status: (input.status?.toUpperCase() ?? "ACTIVE") as never,
    },
  });
  return toHabitDto(h, [], todayIn(tz));
}

export async function updateHabit(db: Db, userId: string, id: string, input: UpdateHabitInput) {
  const cur = await findOwned(db, userId, id);
  const start = input.startDate ?? day(cur.startDate);
  const end = input.endDate === undefined ? (cur.endDate ? day(cur.endDate) : null) : input.endDate;
  if (end && end < start) throw bad("endDate", "End date can't be before the start date");
  await db.habit.update({
    where: { id },
    data: {
      title: input.title,
      description: input.description,
      trackingType: input.trackingType?.toUpperCase() as never,
      targetValue: input.targetValue,
      unit: input.unit,
      schedule: input.schedule as object | undefined,
      startDate: input.startDate ? asDate(input.startDate) : undefined,
      endDate: input.endDate === undefined ? undefined : input.endDate ? asDate(input.endDate) : null,
      status: input.status?.toUpperCase() as never,
    },
  });
  return getHabit(db, userId, id);
}

export async function softDeleteHabit(db: Db, userId: string, id: string) {
  await findOwned(db, userId, id);
  await db.habit.update({ where: { id }, data: { deletedAt: new Date() } });
}

/** Check in, or correct a past day. One log per habit per local day. */
export async function upsertLog(
  db: Db,
  userId: string,
  id: string,
  date: string,
  input: LogHabitInput,
): Promise<HabitLogDto> {
  const habit = await findOwned(db, userId, id);
  if (!validDate(date)) throw bad("date", "Use a valid date (YYYY-MM-DD)");
  const today = todayIn(await userTimezone(db, userId));
  if (date > today) throw bad("date", "You can't check in for a future day");
  if (date < day(habit.startDate)) throw bad("date", "That day is before the habit started");

  let status: HabitLog["status"];
  let value: number | null = null;
  if (input.status === "skipped") {
    status = "SKIPPED";
  } else if (habit.trackingType === "YES_NO") {
    status = "COMPLETED";
  } else {
    if (input.value === undefined) throw bad("value", "Enter an amount, or skip the day");
    value = input.value;
    const reached = habit.targetValue ? value >= habit.targetValue : value > 0;
    status = reached ? "COMPLETED" : "INCOMPLETE";
  }
  const row = await db.habitLog.upsert({
    where: { habitId_localDate: { habitId: id, localDate: asDate(date) } },
    create: {
      habitId: id,
      userId,
      localDate: asDate(date),
      status,
      value,
      note: input.note ?? null,
      completedAt: status === "COMPLETED" ? new Date() : null,
    },
    update: {
      status,
      value,
      note: input.note ?? null,
      completedAt: status === "COMPLETED" ? new Date() : null,
    },
  });
  return toLogDto(row);
}

export async function deleteLog(db: Db, userId: string, id: string, date: string) {
  await findOwned(db, userId, id);
  if (!validDate(date)) throw bad("date", "Use a valid date (YYYY-MM-DD)");
  const res = await db.habitLog.deleteMany({ where: { habitId: id, userId, localDate: asDate(date) } });
  if (res.count === 0) throw notFound("Check-in");
}

export async function listLogs(db: Db, userId: string, id: string, from: string, to: string) {
  await findOwned(db, userId, id);
  if (!validDate(from) || !validDate(to) || to < from) throw bad("to", "Use a valid date range");
  if ((Date.parse(to) - Date.parse(from)) / 86_400_000 > 366)
    throw bad("to", "Ranges are limited to one year");
  const rows = await db.habitLog.findMany({
    where: { habitId: id, userId, localDate: { gte: asDate(from), lte: asDate(to) } },
    orderBy: { localDate: "asc" },
  });
  return rows.map(toLogDto);
}
