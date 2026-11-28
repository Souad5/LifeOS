import type { FinanceCategoryDto } from "@lifeos/shared";
import type { FinanceCategory } from "@prisma/client";
import type { Db, Tx } from "../../lib/db";
import { isUniqueViolation } from "../../lib/create";
import { AppError, notFound } from "../../lib/errors";

type Client = Db | Tx;
const DUPLICATE = () =>
  new AppError("CONFLICT", "You already have a category with that name", { name: "Already exists" });
export const toCategoryDto = (c: FinanceCategory): FinanceCategoryDto => ({
  id: c.id,
  name: c.name,
  kind: c.kind.toLowerCase() as FinanceCategoryDto["kind"],
});

export async function listFinanceCategories(db: Db, userId: string, kind?: string) {
  const rows = await db.financeCategory.findMany({
    where: { userId, ...(kind ? { kind: kind.toUpperCase() as never } : {}) },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  return rows.map(toCategoryDto);
}

export async function createFinanceCategory(
  db: Client,
  userId: string,
  input: { name: string; kind: string },
) {
  try {
    return toCategoryDto(
      await db.financeCategory.create({
        data: { userId, name: input.name, kind: input.kind.toUpperCase() as never },
      }),
    );
  } catch (e) {
    throw isUniqueViolation(e) ? DUPLICATE() : e;
  }
}

export async function findFinanceCategory(db: Client, userId: string, id: string) {
  const c = await db.financeCategory.findFirst({ where: { id, userId } });
  if (!c) throw notFound("Category");
  return c;
}

export async function renameFinanceCategory(db: Db, userId: string, id: string, name: string) {
  await findFinanceCategory(db, userId, id);
  try {
    return toCategoryDto(await db.financeCategory.update({ where: { id }, data: { name } }));
  } catch (e) {
    throw isUniqueViolation(e) ? DUPLICATE() : e;
  }
}

export async function deleteFinanceCategory(db: Db, userId: string, id: string) {
  await findFinanceCategory(db, userId, id);
  if ((await db.transaction.count({ where: { categoryId: id } })) > 0) {
    throw new AppError("CONFLICT", "This category is used by transactions and can't be deleted");
  }
  await db.financeCategory.delete({ where: { id } });
}
