import type { BudgetLineDto } from "@lifeos/shared";
import type { Db } from "../../lib/db";
import { notFound } from "../../lib/errors";
import { findFinanceCategory } from "./categories";
import { bad, num } from "./common";

export function budgetLine(categoryId: string, limit: bigint, spent: bigint): BudgetLineDto {
  const over = limit === 0n ? spent > 0n : spent >= limit;
  const warning = limit > 0n && spent * 5n >= limit * 4n; // 80%
  return {
    categoryId,
    limitMinor: num(limit),
    spentMinor: num(spent),
    remainingMinor: num(limit - spent),
    percentUsed: limit === 0n ? null : Number(spent) / Number(limit),
    state: over ? "over" : warning ? "warning" : "ok",
  };
}

export async function setBudget(
  db: Db,
  userId: string,
  input: { month: string; categoryId: string; limitMinor: number },
) {
  const c = await findFinanceCategory(db, userId, input.categoryId);
  if (c.kind !== "EXPENSE") throw bad("categoryId", "Budgets are set on expense categories");
  const row = await db.budget.upsert({
    where: { userId_month_categoryId: { userId, month: input.month, categoryId: input.categoryId } },
    create: {
      userId,
      month: input.month,
      categoryId: input.categoryId,
      limitMinor: BigInt(input.limitMinor),
    },
    update: { limitMinor: BigInt(input.limitMinor) },
  });
  return { month: row.month, categoryId: row.categoryId, limitMinor: num(row.limitMinor) };
}

export async function removeBudget(db: Db, userId: string, month: string, categoryId: string) {
  const res = await db.budget.deleteMany({ where: { userId, month, categoryId } });
  if (res.count === 0) throw notFound("Budget");
}
