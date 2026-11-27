import type { ReportsDto } from "@lifeos/shared";
import type { Db } from "../../lib/db";
import { financeSummary } from "../finance/summary";
import { listHabits } from "../habits/service";
import { occurrenceInstant } from "../tasks/recurrence";
import { addDays, todayIn, userTimezone } from "../tasks/series";

const WEEKS = 8;

const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

export async function reportsOverview(db: Db, userId: string, months: number): Promise<ReportsDto> {
  const tz = await userTimezone(db, userId);
  const today = todayIn(tz);
  const prefs = await db.userPreferences.findUnique({ where: { userId } });
  const weekStartsOn = prefs?.weekStartsOn ?? 6;

  // Finance: the same summary Finance shows, one per month, so the two can never disagree.
  const current = today.slice(0, 7);
  const list = Array.from({ length: months }, (_, i) => shiftMonth(current, i - (months - 1)));
  const summaries = await Promise.all(list.map((m) => financeSummary(db, userId, m)));
  const monthRows = summaries.map((s) => ({
    month: s.month,
    incomeMinor: s.incomeMinor,
    expensesMinor: s.expensesMinor,
    netMinor: s.netCashFlowMinor,
    savingsRate: s.incomeMinor > 0 ? Math.round((s.netCashFlowMinor / s.incomeMinor) * 100) / 100 : null,
  }));
  const byCategory = new Map<string | null, number>();
  for (const s of summaries)
    for (const c of s.expensesByCategory)
      byCategory.set(c.categoryId, (byCategory.get(c.categoryId) ?? 0) + c.amountMinor);
  const names = new Map(
    (await db.financeCategory.findMany({ where: { userId }, select: { id: true, name: true } })).map((c) => [
      c.id,
      c.name,
    ]),
  );
  const topCategories = [...byCategory.entries()]
    .filter(([, amount]) => amount > 0)
    .map(([categoryId, amountMinor]) => ({
      categoryId,
      name: categoryId ? (names.get(categoryId) ?? "Deleted category") : "Uncategorized",
      amountMinor,
    }))
    .sort((a, b) => b.amountMinor - a.amountMinor || a.name.localeCompare(b.name));

  // Tasks: completed per week, weeks starting on the user's chosen first day.
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  const thisWeek = addDays(today, -((dow - weekStartsOn + 7) % 7));
  const starts = Array.from({ length: WEEKS }, (_, i) => addDays(thisWeek, (i - (WEEKS - 1)) * 7));
  const completedByWeek = await Promise.all(
    starts.map(async (weekStart) => ({
      weekStart,
      completed: await db.task.count({
        where: {
          userId,
          deletedAt: null,
          status: "COMPLETED",
          completedAt: {
            gte: occurrenceInstant(weekStart, "00:00", tz),
            lt: occurrenceInstant(addDays(weekStart, 7), "00:00", tz),
          },
        },
      }),
    })),
  );
  const overdueNow = await db.task.count({
    where: { userId, deletedAt: null, status: { in: ["TODO", "IN_PROGRESS"] }, dueAt: { lt: new Date() } },
  });

  const habits = (await listHabits(db, userId)).map((h) => ({
    id: h.id,
    title: h.title,
    adherence: h.stats.adherence,
    currentStreak: h.stats.currentStreak,
    bestStreak: h.stats.bestStreak,
  }));

  return {
    currency: "BDT",
    months: monthRows,
    topCategories,
    tasks: {
      completedByWeek,
      totalCompleted: completedByWeek.reduce((s, w) => s + w.completed, 0),
      overdueNow,
    },
    habits,
  };
}
