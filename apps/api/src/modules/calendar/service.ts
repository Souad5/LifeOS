import {
  checkEventShape,
  type CalendarDto,
  type CalendarTaskDto,
  type CreateEventInput,
  type EventDto,
  type EventSavedDto,
  type UpdateEventInput,
} from "@lifeos/shared";
import type { CalendarEvent, Prisma, Task } from "@prisma/client";
import type { Db, Tx } from "../../lib/db";
import { AppError, notFound } from "../../lib/errors";
import { occurrenceInstant } from "../tasks/recurrence";
import { addDays, userTimezone } from "../tasks/series";
import { holidaysBetween } from "../holidays/service";

type Client = Db | Tx;
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const asDate = (s: string | null | undefined) => (s ? new Date(`${s}T00:00:00.000Z`) : null);
const iso = (d: Date | null) => (d ? d.toISOString() : null);

export const toEventDto = (e: CalendarEvent): EventDto => ({
  id: e.id,
  title: e.title,
  description: e.description,
  location: e.location,
  allDay: e.allDay,
  startsAt: iso(e.startsAt),
  endsAt: iso(e.endsAt),
  startDate: day(e.startDate),
  endDate: day(e.endDate),
  timezone: e.timezone,
});

/** Other timed events that overlap this one. Touching end-to-start is not an overlap. */
async function findOverlaps(db: Client, userId: string, e: CalendarEvent) {
  if (e.allDay || !e.startsAt || !e.endsAt) return [];
  const rows = await db.calendarEvent.findMany({
    where: {
      userId,
      deletedAt: null,
      allDay: false,
      id: { not: e.id },
      startsAt: { lt: e.endsAt },
      endsAt: { gt: e.startsAt },
    },
    select: { id: true, title: true },
    orderBy: { startsAt: "asc" },
  });
  return rows;
}

async function saved(db: Client, userId: string, e: CalendarEvent): Promise<EventSavedDto> {
  return { ...toEventDto(e), overlaps: await findOverlaps(db, userId, e) };
}

function invalid(path: string, message: string) {
  return new AppError("VALIDATION_ERROR", "Some fields are invalid", { [path]: message });
}

export async function createEvent(tx: Tx, userId: string, input: CreateEventInput): Promise<EventSavedDto> {
  const tz = input.timezone ?? (await userTimezone(tx, userId));
  const allDay = input.allDay === true;
  const e = await tx.calendarEvent.create({
    data: {
      userId,
      title: input.title,
      description: input.description ?? null,
      location: input.location ?? null,
      allDay,
      startsAt: allDay ? null : new Date(input.startsAt!),
      endsAt: allDay ? null : new Date(input.endsAt!),
      startDate: allDay ? asDate(input.startDate) : null,
      endDate: allDay ? asDate(input.endDate ?? input.startDate) : null,
      timezone: tz,
    },
  });
  return saved(tx, userId, e);
}

async function findOwned(db: Client, userId: string, id: string): Promise<CalendarEvent> {
  const e = await db.calendarEvent.findFirst({ where: { id, userId, deletedAt: null } });
  if (!e) throw notFound("Event");
  return e;
}

export async function getEvent(db: Db, userId: string, id: string) {
  return toEventDto(await findOwned(db, userId, id));
}

export async function updateEvent(
  db: Db,
  userId: string,
  id: string,
  input: UpdateEventInput,
): Promise<EventSavedDto> {
  const cur = await findOwned(db, userId, id);
  const allDay = input.allDay ?? cur.allDay;
  // Merge with what's stored, then check the same rules as creation.
  let startDate: string | null = null;
  let endDate: string | null = null;
  let startsAt: string | null = null;
  let endsAt: string | null = null;
  if (allDay) {
    startDate = input.startDate ?? (cur.allDay ? day(cur.startDate) : null);
    endDate = input.endDate ?? (cur.allDay && input.startDate === undefined ? day(cur.endDate) : null);
  } else {
    startsAt = input.startsAt ?? (cur.allDay ? null : iso(cur.startsAt));
    endsAt = input.endsAt ?? (cur.allDay ? null : iso(cur.endsAt));
  }
  const problem = checkEventShape({ allDay, startDate, endDate, startsAt, endsAt });
  if (problem) throw invalid(problem.path, problem.message);

  const data: Prisma.CalendarEventUpdateInput = {
    title: input.title,
    description: input.description,
    location: input.location,
    timezone: input.timezone,
    allDay,
    startsAt: startsAt ? new Date(startsAt) : null,
    endsAt: endsAt ? new Date(endsAt) : null,
    startDate: asDate(startDate),
    endDate: asDate(endDate ?? startDate),
  };
  const e = await db.calendarEvent.update({ where: { id }, data });
  return saved(db, userId, e);
}

export async function softDeleteEvent(db: Db, userId: string, id: string) {
  await findOwned(db, userId, id);
  await db.calendarEvent.update({ where: { id }, data: { deletedAt: new Date() } });
}

const toCalendarTask = (t: Task, now: Date): CalendarTaskDto => ({
  id: t.id,
  title: t.title,
  status: t.status.toLowerCase() as CalendarTaskDto["status"],
  priority: t.priority.toLowerCase() as CalendarTaskDto["priority"],
  dueAt: iso(t.dueAt),
  scheduledStartAt: iso(t.scheduledStartAt),
  scheduledEndAt: iso(t.scheduledEndAt),
  overdue: (t.status === "TODO" || t.status === "IN_PROGRESS") && t.dueAt !== null && t.dueAt < now,
});

/** Events and tasks for local days [from, to], using the user's time zone for the day boundaries. */
export async function calendarView(db: Db, userId: string, from: string, to: string): Promise<CalendarDto> {
  const tz = await userTimezone(db, userId);
  const start = occurrenceInstant(from, "00:00", tz);
  const end = occurrenceInstant(addDays(to, 1), "00:00", tz);
  const [events, tasks, holidays] = await Promise.all([
    db.calendarEvent.findMany({
      where: {
        userId,
        deletedAt: null,
        OR: [
          { allDay: false, startsAt: { lt: end }, endsAt: { gt: start } },
          { allDay: true, startDate: { lte: asDate(to)! }, endDate: { gte: asDate(from)! } },
        ],
      },
      orderBy: [{ startsAt: "asc" }, { startDate: "asc" }, { id: "asc" }],
    }),
    db.task.findMany({
      where: {
        userId,
        deletedAt: null,
        status: { not: "CANCELLED" },
        OR: [{ dueAt: { gte: start, lt: end } }, { scheduledStartAt: { gte: start, lt: end } }],
      },
      orderBy: [{ scheduledStartAt: "asc" }, { dueAt: "asc" }, { id: "asc" }],
    }),
    holidaysBetween(db, userId, from, to),
  ]);
  const now = new Date();
  return {
    range: { from, to, timezone: tz, startInstant: start.toISOString(), endInstant: end.toISOString() },
    events: events.map(toEventDto),
    tasks: tasks.map((t) => toCalendarTask(t, now)),
    holidays,
  };
}
