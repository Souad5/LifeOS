import type { CategoryDto } from "@lifeos/shared";
import type { Category } from "@prisma/client";
import type { Db } from "../../lib/db";
import { AppError, notFound } from "../../lib/errors";
import { isUniqueViolation } from "../../lib/create";

export const toCategoryDto = (c: Category): CategoryDto => ({ id: c.id, name: c.name });
export const DUPLICATE = () =>
  new AppError("CONFLICT", "You already have a category with that name", { name: "Already exists" });

export async function listCategories(db: Db, userId: string): Promise<CategoryDto[]> {
  const rows = await db.category.findMany({ where: { userId }, orderBy: [{ name: "asc" }, { id: "asc" }] });
  return rows.map(toCategoryDto);
}

export async function updateCategory(db: Db, userId: string, id: string, name: string) {
  const found = await db.category.findFirst({ where: { id, userId } });
  if (!found) throw notFound("Category");
  try {
    return toCategoryDto(await db.category.update({ where: { id }, data: { name } }));
  } catch (e) {
    throw isUniqueViolation(e) ? DUPLICATE() : e;
  }
}

export async function deleteCategory(db: Db, userId: string, id: string): Promise<void> {
  const found = await db.category.findFirst({ where: { id, userId } });
  if (!found) throw notFound("Category");
  const used = await db.task.count({ where: { userId, categoryId: id } });
  if (used > 0) throw new AppError("CONFLICT", "This category is used by tasks and can't be deleted");
  await db.category.delete({ where: { id } });
}
