import type { CreateTaskInput, ListTasksQuery, TaskDto, UpdateTaskInput } from "@lifeos/shared";
import type { Prisma, Task } from "@prisma/client";
import type { Db, Tx } from "../../lib/db";
import { AppError, notFound } from "../../lib/errors";
import { paginate } from "../../lib/page";
import { ensureAllHorizons } from "./series";

const OPEN = ["TODO", "IN_PROGRESS"] as const;
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const iso = (d: Date | null) => (d ? d.toISOString() : null);
const lower = <T extends string>(s: T) => s.toLowerCase() as Lowercase<T>;
const upper = (s?: string) => s?.toUpperCase() as never;
const at = (s: string | null | undefined) => (s ? new Date(s) : s);

export function toTaskDto(t: Task, now = new Date()): TaskDto {
  const open = t.status === "TODO" || t.status === "IN_PROGRESS";
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    notes: t.notes,
    status: lower(t.status),
    priority: lower(t.priority),
    categoryId: t.categoryId,
    projectId: t.projectId,
    goalId: t.goalId,
    dueAt: iso(t.dueAt),
    scheduledStartAt: iso(t.scheduledStartAt),
    scheduledEndAt: iso(t.scheduledEndAt),
    estimatedMinutes: t.estimatedMinutes,
    actualMinutes: t.actualMinutes,
    completedAt: iso(t.completedAt),
    seriesId: t.seriesId,
    occurrenceDate: day(t.occurrenceDate),
    overdue: open && t.deletedAt === null && t.dueAt !== null && t.dueAt < now,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

type Client = Db | Tx;

/** Linked records must belong to the same owner and be active; otherwise they "don't exist". */
export async function assertLinks(
  db: Client,
  userId: string,
  links: { projectId?: string | null; categoryId?: string | null; goalId?: string | null },
) {
  if (links.projectId) {
    const p = await db.project.findFirst({
      where: { id: links.projectId, userId, deletedAt: null },
      select: { id: true },
    });
    if (!p) throw notFound("Project");
  }
  if (links.goalId) {
    const g = await db.goal.findFirst({
      where: { id: links.goalId, userId, deletedAt: null },
      select: { id: true },
    });
    if (!g) throw notFound("Goal");
  }
  if (links.categoryId) {
    const c = await db.category.findFirst({ where: { id: links.categoryId, userId }, select: { id: true } });
    if (!c) throw notFound("Category");
  }
}

export function taskCreateData(userId: string, input: CreateTaskInput): Prisma.TaskUncheckedCreateInput {
  return {
    userId,
    title: input.title,
    description: input.description ?? null,
    notes: input.notes ?? null,
    status: upper(input.status),
    priority: upper(input.priority),
    categoryId: input.categoryId ?? null,
    projectId: input.projectId ?? null,
    goalId: input.goalId ?? null,
    dueAt: at(input.dueAt) ?? null,
    scheduledStartAt: at(input.scheduledStartAt) ?? null,
    scheduledEndAt: at(input.scheduledEndAt) ?? null,
    estimatedMinutes: input.estimatedMinutes ?? null,
    actualMinutes: input.actualMinutes ?? null,
  };
}

export async function createTask(tx: Tx, userId: string, input: CreateTaskInput): Promise<TaskDto> {
  await assertLinks(tx, userId, input);
  return toTaskDto(await tx.task.create({ data: taskCreateData(userId, input) }));
}

export async function findTask(
  db: Client,
  userId: string,
  id: string,
  includeDeleted = false,
): Promise<Task> {
  const t = await db.task.findFirst({
    where: { id, userId, ...(includeDeleted ? {} : { deletedAt: null }) },
  });
  if (!t) throw notFound("Task");
  return t;
}

export async function getTask(db: Db, userId: string, id: string) {
  return toTaskDto(await findTask(db, userId, id));
}

export async function updateTask(
  db: Db,
  userId: string,
  id: string,
  input: UpdateTaskInput,
): Promise<TaskDto> {
  const cur = await findTask(db, userId, id);
  if (input.status && (cur.status === "COMPLETED" || cur.status === "CANCELLED")) {
    throw new AppError("VALIDATION_ERROR", "Some fields are invalid", { status: "Reopen the task first" });
  }
  const start = input.scheduledStartAt === undefined ? cur.scheduledStartAt : at(input.scheduledStartAt);
  const end = input.scheduledEndAt === undefined ? cur.scheduledEndAt : at(input.scheduledEndAt);
  if (start && end && end <= start) {
    throw new AppError("VALIDATION_ERROR", "Some fields are invalid", {
      scheduledEndAt: "End must be after the start",
    });
  }
  await assertLinks(db, userId, input);
  const t = await db.task.update({
    where: { id },
    data: {
      title: input.title,
      description: input.description,
      notes: input.notes,
      status: upper(input.status),
      priority: upper(input.priority),
      categoryId: input.categoryId,
      projectId: input.projectId,
      goalId: input.goalId,
      dueAt: at(input.dueAt),
      scheduledStartAt: at(input.scheduledStartAt),
      scheduledEndAt: at(input.scheduledEndAt),
      estimatedMinutes: input.estimatedMinutes,
      actualMinutes: input.actualMinutes,
    },
  });
  return toTaskDto(t);
}

/** The only place task status changes happen, so the rules in docs/rules.md live in one spot. */
export async function transition(
  db: Db,
  userId: string,
  id: string,
  action: "complete" | "reopen" | "cancel",
): Promise<TaskDto> {
  const cur = await findTask(db, userId, id);
  const isOpen = (OPEN as readonly string[]).includes(cur.status);
  const conflict = (m: string) => new AppError("CONFLICT", m);

  if (action === "complete") {
    if (cur.status === "COMPLETED") return toTaskDto(cur);
    if (!isOpen) throw conflict("Reopen this task before completing it");
    return toTaskDto(
      await db.task.update({ where: { id }, data: { status: "COMPLETED", completedAt: new Date() } }),
    );
  }
  if (action === "cancel") {
    if (cur.status === "CANCELLED") return toTaskDto(cur);
    if (!isOpen) throw conflict("Reopen this task before cancelling it");
    return toTaskDto(
      await db.task.update({ where: { id }, data: { status: "CANCELLED", completedAt: null } }),
    );
  }
  if (isOpen) return toTaskDto(cur);
  return toTaskDto(await db.task.update({ where: { id }, data: { status: "TODO", completedAt: null } }));
}

export async function softDeleteTask(db: Db, userId: string, id: string) {
  await findTask(db, userId, id);
  await db.task.update({ where: { id }, data: { deletedAt: new Date() } });
}

export async function restoreTask(db: Db, userId: string, id: string): Promise<TaskDto> {
  await findTask(db, userId, id, true);
  return toTaskDto(await db.task.update({ where: { id }, data: { deletedAt: null } }));
}

const SORT_FIELDS = { dueAt: "dueAt", priority: "priority", createdAt: "createdAt", title: "title" } as const;

export function orderBy(sort?: string): Prisma.TaskOrderByWithRelationInput[] {
  const desc = sort?.startsWith("-");
  const field = SORT_FIELDS[(desc ? sort!.slice(1) : (sort ?? "createdAt")) as keyof typeof SORT_FIELDS];
  const dir = desc || (!sort && field === "createdAt") ? "desc" : "asc";
  const primary: Prisma.TaskOrderByWithRelationInput =
    field === "dueAt" ? { dueAt: { sort: dir, nulls: "last" } } : { [field]: dir };
  return [primary, { id: "asc" }];
}

export function listWhere(userId: string, q: ListTasksQuery, now: Date): Prisma.TaskWhereInput {
  const and: Prisma.TaskWhereInput[] = [];
  if (q.overdue !== undefined) {
    const overdue: Prisma.TaskWhereInput = { status: { in: [...OPEN] }, dueAt: { lt: now } };
    // NOT(overdue) would drop rows with a NULL dueAt (SQL three-valued logic), so spell it out.
    and.push(
      q.overdue
        ? overdue
        : { OR: [{ status: { notIn: [...OPEN] } }, { dueAt: null }, { dueAt: { gte: now } }] },
    );
  }
  if (q.horizonDays) {
    const cutoff = new Date(now.getTime() + q.horizonDays * 86_400_000);
    and.push({ OR: [{ seriesId: null }, { dueAt: { lte: cutoff } }] });
  }
  if (q.q) {
    and.push({
      OR: [
        { title: { contains: q.q, mode: "insensitive" } },
        { description: { contains: q.q, mode: "insensitive" } },
      ],
    });
  }
  return {
    userId,
    deletedAt: null,
    ...(q.status ? { status: upper(q.status) } : {}),
    ...(q.priority ? { priority: upper(q.priority) } : {}),
    ...(q.projectId ? { projectId: q.projectId } : {}),
    ...(q.goalId ? { goalId: q.goalId } : {}),
    ...(q.categoryId ? { categoryId: q.categoryId } : {}),
    ...(q.dueFrom || q.dueTo
      ? {
          dueAt: {
            gte: q.dueFrom ? new Date(q.dueFrom) : undefined,
            lte: q.dueTo ? new Date(q.dueTo) : undefined,
          },
        }
      : {}),
    ...(and.length ? { AND: and } : {}),
  };
}

export async function listTasks(db: Db, userId: string, q: ListTasksQuery) {
  await ensureAllHorizons(db, userId);
  const now = new Date();
  const where = listWhere(userId, q, now);
  const page = await paginate(
    (p) => db.task.findMany({ where, orderBy: orderBy(q.sort), ...p }),
    q.limit,
    q.cursor,
  );
  return { items: page.items.map((t) => toTaskDto(t, now)), nextCursor: page.nextCursor };
}
