import type { CreateProjectInput, ListProjectsQuery, ProjectDto, UpdateProjectInput } from "@lifeos/shared";
import type { Project } from "@prisma/client";
import type { Db } from "../../lib/db";
import { AppError, notFound } from "../../lib/errors";
import { paginate } from "../../lib/page";

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const toDate = (s: string | null | undefined) => (s ? new Date(`${s}T00:00:00.000Z`) : s);

export const toProjectDto = (p: Project): ProjectDto => ({
  id: p.id,
  name: p.name,
  description: p.description,
  status: p.status.toLowerCase() as ProjectDto["status"],
  startDate: day(p.startDate),
  targetDate: day(p.targetDate),
  createdAt: p.createdAt.toISOString(),
  updatedAt: p.updatedAt.toISOString(),
});

const upperStatus = (s?: string) => s?.toUpperCase() as Project["status"] | undefined;

export function projectCreateData(userId: string, input: CreateProjectInput) {
  return {
    userId,
    name: input.name,
    description: input.description ?? null,
    status: upperStatus(input.status),
    startDate: toDate(input.startDate) ?? null,
    targetDate: toDate(input.targetDate) ?? null,
  };
}

async function findOwned(db: Db, userId: string, id: string, includeDeleted = false) {
  const p = await db.project.findFirst({
    where: { id, userId, ...(includeDeleted ? {} : { deletedAt: null }) },
  });
  if (!p) throw notFound("Project");
  return p;
}

export async function getProject(db: Db, userId: string, id: string) {
  return toProjectDto(await findOwned(db, userId, id));
}

export async function listProjects(db: Db, userId: string, q: ListProjectsQuery) {
  const where = { userId, deletedAt: null, ...(q.status ? { status: upperStatus(q.status) } : {}) };
  const page = await paginate(
    (p) => db.project.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "asc" }], ...p }),
    q.limit,
    q.cursor,
  );
  return { items: page.items.map(toProjectDto), nextCursor: page.nextCursor };
}

export async function updateProject(db: Db, userId: string, id: string, input: UpdateProjectInput) {
  const cur = await findOwned(db, userId, id);
  const start = input.startDate === undefined ? day(cur.startDate) : input.startDate;
  const target = input.targetDate === undefined ? day(cur.targetDate) : input.targetDate;
  if (start && target && target < start) {
    throw new AppError("VALIDATION_ERROR", "Some fields are invalid", {
      targetDate: "Target date can't be before the start date",
    });
  }
  const p = await db.project.update({
    where: { id },
    data: {
      name: input.name,
      description: input.description,
      status: upperStatus(input.status),
      startDate: toDate(input.startDate),
      targetDate: toDate(input.targetDate),
    },
  });
  return toProjectDto(p);
}

export async function softDeleteProject(db: Db, userId: string, id: string) {
  await findOwned(db, userId, id);
  await db.project.update({ where: { id }, data: { deletedAt: new Date() } });
}

export async function restoreProject(db: Db, userId: string, id: string) {
  await findOwned(db, userId, id, true);
  return toProjectDto(await db.project.update({ where: { id }, data: { deletedAt: null } }));
}
