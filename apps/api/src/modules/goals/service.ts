import type { CreateGoalInput, GoalDto, ListGoalsQuery, MilestoneDto, UpdateGoalInput } from "@lifeos/shared";
import type { Goal, Milestone, Prisma } from "@prisma/client";
import type { Db, Tx } from "../../lib/db";
import { AppError, notFound } from "../../lib/errors";
import { paginate } from "../../lib/page";
import { computeProgress } from "./progress";

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const asDate = (s: string | null | undefined) => (s ? new Date(`${s}T00:00:00.000Z`) : s);
const lower = <T extends string>(s: T) => s.toLowerCase() as Lowercase<T>;
const upper = (s?: string) => s?.toUpperCase() as never;
const bad = (field: string, message: string) =>
  new AppError("VALIDATION_ERROR", "Some fields are invalid", { [field]: message });

type LinkedTask = { id: string; title: string; status: string; dueAt: Date | null };
type GoalRow = Goal & { milestones: Milestone[]; tasks: LinkedTask[] };

const include = {
  milestones: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
  tasks: {
    where: { deletedAt: null, status: { not: "CANCELLED" } },
    select: { id: true, title: true, status: true, dueAt: true },
  },
} satisfies Prisma.GoalInclude;

export const toMilestoneDto = (m: Milestone): MilestoneDto => ({
  id: m.id,
  title: m.title,
  dueDate: day(m.dueDate),
  status: lower(m.status),
  completedAt: m.completedAt ? m.completedAt.toISOString() : null,
  sortOrder: m.sortOrder,
});

export function toGoalDto(g: GoalRow): GoalDto {
  const open = g.tasks.filter((t) => t.status === "TODO" || t.status === "IN_PROGRESS");
  const dueFirst = [...open].sort(
    (a, b) => (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity),
  );
  const nextTask = dueFirst[0];
  const nextMilestone = g.milestones.find((m) => m.status === "OPEN");
  return {
    id: g.id,
    title: g.title,
    description: g.description,
    notes: g.notes,
    category: lower(g.category),
    customCategory: g.customCategory,
    priority: lower(g.priority),
    status: lower(g.status),
    targetDate: day(g.targetDate),
    completedAt: g.completedAt ? g.completedAt.toISOString() : null,
    progressMethod: lower(g.progressMethod),
    manualPercent: g.manualPercent,
    targetValue: g.targetValue,
    currentValue: g.currentValue,
    unit: g.unit,
    progress: computeProgress({
      method: lower(g.progressMethod),
      manualPercent: g.manualPercent,
      targetValue: g.targetValue,
      currentValue: g.currentValue,
      unit: g.unit,
      milestonesTotal: g.milestones.length,
      milestonesDone: g.milestones.filter((m) => m.status === "COMPLETED").length,
    }),
    milestones: g.milestones.map(toMilestoneDto),
    linkedTasks: { open: open.length, completed: g.tasks.filter((t) => t.status === "COMPLETED").length },
    nextAction: nextTask
      ? {
          kind: "task",
          id: nextTask.id,
          title: nextTask.title,
          due: nextTask.dueAt ? nextTask.dueAt.toISOString() : null,
        }
      : nextMilestone
        ? {
            kind: "milestone",
            id: nextMilestone.id,
            title: nextMilestone.title,
            due: day(nextMilestone.dueDate),
          }
        : null,
    createdAt: g.createdAt.toISOString(),
    updatedAt: g.updatedAt.toISOString(),
  };
}

async function findRow(db: Db | Tx, userId: string, id: string, includeDeleted = false): Promise<GoalRow> {
  const g = await db.goal.findFirst({
    where: { id, userId, ...(includeDeleted ? {} : { deletedAt: null }) },
    include,
  });
  if (!g) throw notFound("Goal");
  return g as GoalRow;
}

export const getGoal = async (db: Db, userId: string, id: string) => toGoalDto(await findRow(db, userId, id));

export async function listGoals(db: Db, userId: string, q: ListGoalsQuery) {
  const where: Prisma.GoalWhereInput = {
    userId,
    deletedAt: null,
    ...(q.status ? { status: upper(q.status) } : {}),
    ...(q.category ? { category: upper(q.category) } : {}),
  };
  const page = await paginate(
    (p) => db.goal.findMany({ where, include, orderBy: [{ createdAt: "desc" }, { id: "asc" }], ...p }),
    q.limit,
    q.cursor,
  );
  return { items: (page.items as GoalRow[]).map(toGoalDto), nextCursor: page.nextCursor };
}

export async function createGoal(tx: Tx, userId: string, input: CreateGoalInput): Promise<GoalDto> {
  const status = input.status ?? "not_started";
  const g = await tx.goal.create({
    data: {
      userId,
      title: input.title,
      description: input.description ?? null,
      notes: input.notes ?? null,
      category: upper(input.category ?? "personal"),
      customCategory: input.category === "custom" ? (input.customCategory ?? null) : null,
      priority: upper(input.priority ?? "medium"),
      status: upper(status),
      targetDate: asDate(input.targetDate) ?? null,
      completedAt: status === "completed" ? new Date() : null,
      progressMethod: upper(input.progressMethod ?? "manual"),
      manualPercent: input.manualPercent ?? 0,
      targetValue: input.targetValue ?? null,
      currentValue: input.currentValue ?? 0,
      unit: input.unit ?? null,
    },
    include,
  });
  return toGoalDto(g as GoalRow);
}

export async function updateGoal(
  db: Db,
  userId: string,
  id: string,
  input: UpdateGoalInput,
): Promise<GoalDto> {
  const cur = await findRow(db, userId, id);
  const category = input.category ?? lower(cur.category);
  const customCategory = input.customCategory === undefined ? cur.customCategory : input.customCategory;
  const method = input.progressMethod ?? lower(cur.progressMethod);
  const target = input.targetValue === undefined ? cur.targetValue : input.targetValue;
  if (category === "custom" && !customCategory) throw bad("customCategory", "Name your custom category");
  if (method === "measurable" && !target) throw bad("targetValue", "Set a target for a measurable goal");

  // Status is only ever changed explicitly: a passed date or finished milestones never complete a goal.
  const completing = input.status === "completed" && cur.status !== "COMPLETED";
  const leaving = input.status !== undefined && input.status !== "completed" && cur.status === "COMPLETED";
  await db.goal.update({
    where: { id },
    data: {
      title: input.title,
      description: input.description,
      notes: input.notes,
      category: upper(input.category),
      customCategory: category === "custom" ? customCategory : null,
      priority: upper(input.priority),
      status: upper(input.status),
      targetDate: asDate(input.targetDate),
      completedAt: completing ? new Date() : leaving ? null : undefined,
      progressMethod: upper(input.progressMethod),
      manualPercent: input.manualPercent,
      targetValue: input.targetValue,
      currentValue: input.currentValue,
      unit: input.unit,
    },
  });
  return getGoal(db, userId, id);
}

export async function softDeleteGoal(db: Db, userId: string, id: string) {
  await findRow(db, userId, id);
  await db.goal.update({ where: { id }, data: { deletedAt: new Date() } });
}

export async function restoreGoal(db: Db, userId: string, id: string) {
  await findRow(db, userId, id, true);
  await db.goal.update({ where: { id }, data: { deletedAt: null } });
  return getGoal(db, userId, id);
}

// ---- milestones -------------------------------------------------------------------------

export async function addMilestone(
  db: Db,
  userId: string,
  goalId: string,
  input: { title: string; dueDate?: string | null },
) {
  await findRow(db, userId, goalId);
  const last = await db.milestone.aggregate({ where: { goalId }, _max: { sortOrder: true } });
  const m = await db.milestone.create({
    data: {
      goalId,
      userId,
      title: input.title,
      dueDate: asDate(input.dueDate) ?? null,
      sortOrder: (last._max.sortOrder ?? -1) + 1,
    },
  });
  return toMilestoneDto(m);
}

async function findMilestone(db: Db, userId: string, goalId: string, id: string) {
  await findRow(db, userId, goalId);
  const m = await db.milestone.findFirst({ where: { id, goalId, userId } });
  if (!m) throw notFound("Milestone");
  return m;
}

export async function updateMilestone(
  db: Db,
  userId: string,
  goalId: string,
  id: string,
  input: { title?: string; dueDate?: string | null; status?: "open" | "completed"; sortOrder?: number },
) {
  const cur = await findMilestone(db, userId, goalId, id);
  const completing = input.status === "completed" && cur.status !== "COMPLETED";
  const reopening = input.status === "open" && cur.status === "COMPLETED";
  const m = await db.milestone.update({
    where: { id },
    data: {
      title: input.title,
      dueDate: asDate(input.dueDate),
      status: upper(input.status),
      sortOrder: input.sortOrder,
      completedAt: completing ? new Date() : reopening ? null : undefined,
    },
  });
  return toMilestoneDto(m);
}

export async function deleteMilestone(db: Db, userId: string, goalId: string, id: string) {
  await findMilestone(db, userId, goalId, id);
  await db.milestone.delete({ where: { id } });
}
