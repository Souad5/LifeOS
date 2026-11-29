import type { BudgetLineDto } from "@lifeos/shared";
import type { Budget } from "@prisma/client";
import type { Db } from "../../lib/db";
import { notFound } from "../../lib/errors";
import { findFinanceCategory } from "./categories";
import { bad, num } from "./common";

/** The month before `month` (YYYY-MM). */
export function prevMonth(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * The budget that applies to each category in `month`: a budget set for that month, or a repeating one from an
 * earlier month that hasn't ended. If several qualify, the most recently set one wins, so setting a budget
 * in a later month overrides an older repeating one from then on.
 */
export async function effectiveBudgets(db: Db, userId: string, month: string): Promise<Budget[]> {
  const rows = await db.budget.findMany({
    where: {
      userId,
      OR: [
        { month },
        { month: { lt: month }, repeats: true, OR: [{ repeatUntil: null }, { repeatUntil: { gte: month } }] },
      ],
    },
    orderBy: [{ month: "asc" }, { createdAt: "asc" }],
  });
  const byCategory = new Map<string, Budget>();
  for (const r of rows) byCategory.set(r.categoryId, r); // later months replace earlier ones
  return [...byCategory.values()].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

export function budgetLine(
  categoryId: string,
  limit: bigint,
  spent: bigint,
  source: { repeats: boolean; fromMonth: string } = { repeats: false, fromMonth: "" },
): BudgetLineDto {
  const over = limit === 0n ? spent > 0n : spent >= limit;
  const warning = limit > 0n && spent * 5n >= limit * 4n; // 80%
  return {
    categoryId,
    limitMinor: num(limit),
    spentMinor: num(spent),
    remainingMinor: num(limit - spent),
    repeats: source.repeats,
    fromMonth: source.fromMonth,
    percentUsed: limit === 0n ? null : Number(spent) / Number(limit),
    state: over ? "over" : warning ? "warning" : "ok",
  };
}

export async function setBudget(
  db: Db,
  userId: string,
  input: { month: string; categoryId: string; limitMinor: number; repeats?: boolean },
) {
  const c = await findFinanceCategory(db, userId, input.categoryId);
  if (c.kind !== "EXPENSE") throw bad("categoryId", "Budgets are set on expense categories");
  const repeats = input.repeats ?? false;
  const row = await db.budget.upsert({
    where: { userId_month_categoryId: { userId, month: input.month, categoryId: input.categoryId } },
    create: {
      userId,
      month: input.month,
      categoryId: input.categoryId,
      limitMinor: BigInt(input.limitMinor),
      repeats,
    },
    update: { limitMinor: BigInt(input.limitMinor), repeats, repeatUntil: null },
  });
  return { month: row.month, categoryId: row.categoryId, limitMinor: num(row.limitMinor), repeats: row.repeats };
}

/**
 * Removes the budget for a category from `month`:
 *  - a budget set only for this month is deleted (an earlier repeating one, if any, applies again);
 *  - a repeating budget stops repeating from this month, so the category has no budget from here on, and months
 *    before it keep theirs, so past reports don't change.
 */
export async function removeBudget(
  db: Db,
  userId: string,
  month: string,
  categoryId: string,
  scope: "budget" | "repeat" = "budget",
) {
  if (scope === "repeat") {
    // Only end the repeating; never delete a budget row. Safe to call when nothing repeats.
    await db.budget.updateMany({
      where: {
        userId,
        categoryId,
        month: { lt: month },
        repeats: true,
        OR: [{ repeatUntil: null }, { repeatUntil: { gte: month } }],
      },
      data: { repeatUntil: prevMonth(month) },
    });
    return;
  }
  await db.$transaction(async (tx) => {
    const own = await tx.budget.findUnique({
      where: { userId_month_categoryId: { userId, month, categoryId } },
    });
    if (own && !own.repeats) {
      await tx.budget.delete({ where: { id: own.id } });
      return;
    }
    if (own) await tx.budget.delete({ where: { id: own.id } });
    const ended = await tx.budget.updateMany({
      where: {
        userId,
        categoryId,
        month: { lt: month },
        repeats: true,
        OR: [{ repeatUntil: null }, { repeatUntil: { gte: month } }],
      },
      data: { repeatUntil: prevMonth(month) },
    });
    if (!own && ended.count === 0) throw notFound("Budget");
  });
}
