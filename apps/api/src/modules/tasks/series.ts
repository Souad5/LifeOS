import { TZDate } from "@date-fns/tz";
import type { CreateTaskInput, RecurrenceRule, TaskDto, TaskScope, UpdateTaskInput } from "@lifeos/shared";
import type { Prisma, Task, TaskSeries } from "@prisma/client";
import type { Db, Tx } from "../../lib/db";
import { AppError } from "../../lib/errors";
import { expandOccurrences, occurrenceInstant } from "./recurrence";
import { assertLinks, findTask, softDeleteTask, toTaskDto, updateTask } from "./service";

type Client = Db | Tx;
export const WINDOW_DAYS = 60;
const DEFAULT_TZ = "Asia/Dhaka";
const OPEN = ["TODO", "IN_PROGRESS"] as const;
const TEMPLATE_FIELDS = [
  "title",
  "description",
  "notes",
  "priority",
  "categoryId",
  "projectId",
  "goalId",
  "estimatedMinutes",
] as const;
type TemplateField = (typeof TEMPLATE_FIELDS)[number];
type Template = Partial<Record<TemplateField, string | number | null>> & { skipDates?: string[] };

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const asDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
export const addDays = (iso: string, n: number) => ymd(new Date(asDate(iso).getTime() + n * 86_400_000));
export const todayIn = (tz: string, now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);

export async function userTimezone(db: Client, userId: string): Promise<string> {
  const p = await db.userPreferences.findUnique({ where: { userId }, select: { timezone: true } });
  return p?.timezone ?? DEFAULT_TZ;
}

function localTimeOf(isoInstant: string, tz: string): string {
  const d = new TZDate(new Date(isoInstant).getTime(), tz);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

function pickTemplate(input: Record<string, unknown>): Template {
  const out: Template = {};
  for (const f of TEMPLATE_FIELDS) if (input[f] !== undefined) out[f] = input[f] as never;
  return out;
}

/** Template fields -> Prisma data for a task row. */
function rowData(t: Template): Prisma.TaskUncheckedUpdateManyInput {
  const d: Prisma.TaskUncheckedUpdateManyInput = {};
  if (t.title !== undefined) d.title = t.title as string;
  if (t.description !== undefined) d.description = t.description as string | null;
  if (t.notes !== undefined) d.notes = t.notes as string | null;
  if (t.priority !== undefined) d.priority = String(t.priority).toUpperCase() as never;
  if (t.categoryId !== undefined) d.categoryId = t.categoryId as string | null;
  if (t.projectId !== undefined) d.projectId = t.projectId as string | null;
  if (t.goalId !== undefined) d.goalId = t.goalId as string | null;
  if (t.estimatedMinutes !== undefined) d.estimatedMinutes = t.estimatedMinutes as number | null;
  return d;
}

/** Inserts the series' missing occurrences up to today + 60 days. Safe to call any number of times, concurrently. */
export async function ensureHorizon(
  db: Client,
  userId: string,
  seriesId: string,
  today: string,
): Promise<number> {
  const s = await db.taskSeries.findFirst({ where: { id: seriesId, userId } });
  if (!s) return 0;
  const startDate = ymd(s.startDate);
  const through = [addDays(today, WINDOW_DAYS), s.endDate ? ymd(s.endDate) : null].filter(Boolean).sort()[0]!;
  const tpl = s.template as Template;
  const skip = new Set(tpl.skipDates ?? []);
  const dates = expandOccurrences({
    rule: s.rule as RecurrenceRule,
    startDate,
    fromDate: startDate > today ? startDate : today,
    throughDate: through,
  }).filter((d) => !skip.has(d));
  if (dates.length === 0) return 0;
  const base = rowData(tpl) as Prisma.TaskCreateManyInput;
  // The unique (series_id, occurrence_date) makes this idempotent and concurrency-safe.
  const res = await db.task.createMany({
    data: dates.map((d) => ({
      ...base,
      title: tpl.title as string,
      userId,
      seriesId,
      occurrenceDate: asDate(d),
      dueAt: occurrenceInstant(d, s.localTime, s.timezone),
    })),
    skipDuplicates: true,
  });
  await db.taskSeries.update({ where: { id: seriesId }, data: { generatedThrough: asDate(through) } });
  return res.count;
}

export async function ensureAllHorizons(db: Client, userId: string): Promise<void> {
  const today = todayIn(await userTimezone(db, userId));
  const active = await db.taskSeries.findMany({
    where: { userId, OR: [{ endDate: null }, { endDate: { gte: asDate(today) } }] },
    select: { id: true },
  });
  for (const s of active) await ensureHorizon(db, userId, s.id, today);
}

export async function createSeries(tx: Tx, userId: string, input: CreateTaskInput): Promise<TaskDto> {
  const rec = input.recurrence!;
  await assertLinks(tx, userId, input);
  const tz = rec.timezone ?? (await userTimezone(tx, userId));
  const today = todayIn(tz);
  const startDate = rec.startDate ?? today;
  const series = await tx.taskSeries.create({
    data: {
      userId,
      rule: rec.rule,
      timezone: tz,
      localTime: rec.localTime,
      startDate: asDate(startDate),
      template: pickTemplate({ ...input, priority: input.priority ?? "medium" }) as Prisma.InputJsonObject,
    },
  });
  await ensureHorizon(tx, userId, series.id, today);
  const first = await tx.task.findFirst({
    where: { seriesId: series.id },
    orderBy: { occurrenceDate: "asc" },
  });
  if (!first)
    throw new AppError("VALIDATION_ERROR", "That repeat rule has no occurrences in the next 60 days", {
      recurrence: "No occurrences",
    });
  return toTaskDto(first);
}

const BAD_FIELD = (f: string) =>
  new AppError("VALIDATION_ERROR", "Some fields are invalid", {
    [f]: "Can only be changed for a single occurrence",
  });

interface Patch {
  tpl: Template;
  localTime?: string;
}

function seriesPatch(input: UpdateTaskInput, tz: string): Patch {
  const allowed = new Set<string>([...TEMPLATE_FIELDS, "dueAt"]);
  for (const k of Object.keys(input)) if (!allowed.has(k)) throw BAD_FIELD(k);
  if (input.dueAt === null) {
    throw new AppError("VALIDATION_ERROR", "Some fields are invalid", {
      dueAt: "A repeating task needs a due time",
    });
  }
  return { tpl: pickTemplate(input), localTime: input.dueAt ? localTimeOf(input.dueAt, tz) : undefined };
}

async function retime(tx: Client, rows: Task[], s: Pick<TaskSeries, "timezone">, localTime: string) {
  for (const r of rows) {
    if (r.occurrenceDate) {
      await tx.task.update({
        where: { id: r.id },
        data: { dueAt: occurrenceInstant(ymd(r.occurrenceDate), localTime, s.timezone) },
      });
    }
  }
}

export async function editWithScope(
  db: Db,
  userId: string,
  id: string,
  scope: TaskScope,
  input: UpdateTaskInput,
): Promise<TaskDto> {
  const cur = await findTask(db, userId, id);
  if (!cur.seriesId || !cur.occurrenceDate || scope === "this") {
    const dto = await updateTask(db, userId, id, input);
    if (cur.seriesId) await db.task.update({ where: { id }, data: { detached: true } });
    return dto;
  }
  const series = await db.taskSeries.findFirstOrThrow({ where: { id: cur.seriesId, userId } });
  const patch = seriesPatch(input, series.timezone);
  await assertLinks(db, userId, input);
  const day = ymd(cur.occurrenceDate);
  const split = scope === "future" && day > ymd(series.startDate);

  await db.$transaction(async (tx) => {
    const today = todayIn(await userTimezone(tx, userId));
    const newLocal = patch.localTime ?? series.localTime;
    const oldTpl = series.template as Template;
    const openUntouched: Prisma.TaskWhereInput = {
      seriesId: series.id,
      deletedAt: null,
      status: { in: [...OPEN] },
      detached: false,
    };
    let targetSeriesId = series.id;

    if (split) {
      const rule = series.rule as RecurrenceRule;
      const before = rule.count
        ? expandOccurrences({
            rule,
            startDate: ymd(series.startDate),
            fromDate: ymd(series.startDate),
            throughDate: addDays(day, -1),
          }).length
        : 0;
      const movable = await tx.task.findMany({
        where: { ...openUntouched, occurrenceDate: { gte: asDate(day) } },
        select: { id: true },
      });
      const moving = new Set([...movable.map((r) => r.id), id]);
      const staying = await tx.task.findMany({
        where: { seriesId: series.id, occurrenceDate: { gte: asDate(day) }, id: { notIn: [...moving] } },
        select: { occurrenceDate: true },
      });
      const skipDates = [
        ...new Set([...(oldTpl.skipDates ?? []), ...staying.map((r) => ymd(r.occurrenceDate!))]),
      ];
      await tx.taskSeries.update({ where: { id: series.id }, data: { endDate: asDate(addDays(day, -1)) } });
      const created = await tx.taskSeries.create({
        data: {
          userId,
          rule: (rule.count ? { ...rule, count: rule.count - before } : rule) as Prisma.InputJsonObject,
          timezone: series.timezone,
          localTime: newLocal,
          startDate: asDate(day),
          template: { ...oldTpl, ...patch.tpl, skipDates } as Prisma.InputJsonObject,
        },
      });
      targetSeriesId = created.id;
      await tx.task.updateMany({
        where: { id: { in: [...moving] } },
        data: { seriesId: created.id, detached: false, ...rowData(patch.tpl) },
      });
      const moved = await tx.task.findMany({ where: { id: { in: [...moving] } } });
      if (patch.localTime) await retime(tx, moved, series, newLocal);
    } else {
      await tx.taskSeries.update({
        where: { id: series.id },
        data: { localTime: newLocal, template: { ...oldTpl, ...patch.tpl } as Prisma.InputJsonObject },
      });
      const where = { OR: [{ ...openUntouched, occurrenceDate: { gte: asDate(today) } }, { id }] };
      await tx.task.updateMany({ where, data: rowData(patch.tpl) });
      if (patch.localTime) await retime(tx, await tx.task.findMany({ where }), series, newLocal);
    }
    await ensureHorizon(tx, userId, targetSeriesId, today);
  });
  return toTaskDto(await findTask(db, userId, id));
}

export async function deleteWithScope(db: Db, userId: string, id: string, scope: TaskScope): Promise<void> {
  const cur = await findTask(db, userId, id);
  if (!cur.seriesId || !cur.occurrenceDate || scope === "this") return softDeleteTask(db, userId, id);
  const day = ymd(cur.occurrenceDate);
  await db.$transaction(async (tx) => {
    const today = todayIn(await userTimezone(tx, userId));
    const from = scope === "series" ? today : day;
    const open: Prisma.TaskWhereInput = {
      seriesId: cur.seriesId,
      deletedAt: null,
      status: { in: [...OPEN] },
    };
    const where = {
      OR: [
        { ...open, occurrenceDate: { gte: asDate(from) } },
        { ...open, id },
      ],
    };
    await tx.task.updateMany({ where, data: { deletedAt: new Date() } });
    // Stop generating: the series ends the day before the deleted range starts.
    await tx.taskSeries.update({
      where: { id: cur.seriesId! },
      data: { endDate: asDate(addDays(from, -1)) },
    });
  });
}
