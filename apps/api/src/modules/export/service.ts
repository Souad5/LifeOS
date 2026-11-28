import type { Db } from "../../lib/db";
import { userTimezone } from "../tasks/series";

/** BigInt money is written as an exact string so nothing is rounded; dates become ISO text. */
const replacer = (_k: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);

export async function buildBackup(db: Db, userId: string, now = new Date()) {
  const where = { userId };
  const [
    preferences,
    categories,
    projects,
    taskSeries,
    tasks,
    habits,
    habitLogs,
    goals,
    milestones,
    accounts,
    financeCategories,
    transactions,
    budgets,
    debts,
    debtPayments,
    savingsGoals,
    savingsContributions,
    calendarEvents,
    holidays,
  ] = await Promise.all([
    db.userPreferences.findUnique({ where: { userId } }),
    db.category.findMany({ where }),
    db.project.findMany({ where }),
    db.taskSeries.findMany({ where }),
    db.task.findMany({ where, orderBy: { createdAt: "asc" } }),
    db.habit.findMany({ where, orderBy: { createdAt: "asc" } }),
    db.habitLog.findMany({ where, orderBy: { localDate: "asc" } }),
    db.goal.findMany({ where, orderBy: { createdAt: "asc" } }),
    db.milestone.findMany({ where }),
    db.account.findMany({ where, orderBy: { createdAt: "asc" } }),
    db.financeCategory.findMany({ where }),
    db.transaction.findMany({ where, orderBy: [{ occurredAt: "asc" }, { id: "asc" }] }),
    db.budget.findMany({ where }),
    db.debt.findMany({ where }),
    db.debtPayment.findMany({ where }),
    db.savingsGoal.findMany({ where }),
    db.savingsContribution.findMany({ where }),
    db.calendarEvent.findMany({ where, orderBy: { createdAt: "asc" } }),
    db.holiday.findMany({ where, orderBy: { date: "asc" } }),
  ]);
  const prefs: Record<string, unknown> = { ...preferences };
  delete prefs.userId;
  return JSON.stringify(
    {
      app: "Sk-Life",
      version: 1,
      exportedAt: now.toISOString(),
      note: "Money amounts are in paisa (1 taka = 100 paisa), written as strings. Deleted items are included.",
      data: {
        preferences: prefs,
        categories,
        projects,
        taskSeries,
        tasks,
        habits,
        habitLogs,
        goals,
        milestones,
        accounts,
        financeCategories,
        transactions,
        budgets,
        debts,
        debtPayments,
        savingsGoals,
        savingsContributions,
        calendarEvents,
        holidays,
      },
    },
    replacer,
    2,
  );
}

/** A text cell safe for Excel and Sheets: quoted when needed, and a leading = + - @ can't run as a formula. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The date and time an instant shows on a wall clock in `tz`. */
function wallTime(at: Date, tz: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

const taka = (minor: bigint) => {
  const abs = minor < 0n ? -minor : minor;
  return `${minor < 0n ? "-" : ""}${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
};

export async function transactionsCsv(db: Db, userId: string): Promise<string> {
  const tz = await userTimezone(db, userId);
  const rows = await db.transaction.findMany({
    where: { userId, deletedAt: null },
    include: { account: { select: { name: true } }, category: { select: { name: true } } },
    orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
  });
  const lines = [["Date", "Time", "Type", "Amount (BDT)", "Account", "Category", "Description"].join(",")];
  for (const t of rows) {
    const wall = wallTime(t.occurredAt, tz);
    lines.push(
      [
        wall.date,
        wall.time,
        t.type.toLowerCase(),
        taka(t.amountMinor),
        csvCell(t.account.name),
        csvCell(t.category?.name ?? ""),
        csvCell(t.description ?? ""),
      ].join(","),
    );
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`; // BOM so Excel reads Bangla text correctly
}
