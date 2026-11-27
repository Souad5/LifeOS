import {
  firstDueOnOrAfter,
  nextMonthDue,
  type CreateRecurringInput,
  type PostRecurringInput,
  type RecurringDto,
  type TransactionDto,
  type UpdateRecurringInput,
} from "@lifeos/shared";
import type { RecurringTransaction } from "@prisma/client";
import type { Db, Tx } from "../../lib/db";
import { AppError, notFound } from "../../lib/errors";
import { occurrenceInstant } from "../tasks/recurrence";
import { todayIn, userTimezone } from "../tasks/series";
import { findActiveAccount } from "./accounts";
import { findFinanceCategory } from "./categories";
import { asDate, bad, day, num } from "./common";
import { createTransaction } from "./transactions";

type Client = Db | Tx;

export const toRecurringDto = (r: RecurringTransaction, today: string): RecurringDto => ({
  id: r.id,
  type: r.type.toLowerCase() as "income" | "expense",
  accountId: r.accountId,
  categoryId: r.categoryId,
  amountMinor: num(r.amountMinor),
  description: r.description,
  dayOfMonth: r.dayOfMonth,
  nextDue: day(r.nextDue)!,
  active: r.active,
  due: r.active && day(r.nextDue)! <= today,
});

async function checkRefs(
  db: Client,
  userId: string,
  type: "income" | "expense",
  accountId?: string,
  categoryId?: string | null,
) {
  if (accountId) await findActiveAccount(db, userId, accountId);
  if (categoryId) {
    const c = await findFinanceCategory(db, userId, categoryId);
    if (c.kind !== type.toUpperCase())
      throw bad("categoryId", `Choose ${type} category for ${type === "income" ? "income" : "an expense"}`);
  }
}

async function findOwned(db: Client, userId: string, id: string) {
  const r = await db.recurringTransaction.findFirst({ where: { id, userId, deletedAt: null } });
  if (!r) throw notFound("Recurring transaction");
  return r;
}

export async function listRecurring(db: Db, userId: string): Promise<RecurringDto[]> {
  const today = todayIn(await userTimezone(db, userId));
  const rows = await db.recurringTransaction.findMany({
    where: { userId, deletedAt: null },
    orderBy: [{ nextDue: "asc" }, { id: "asc" }],
  });
  return rows.map((r) => toRecurringDto(r, today));
}

export async function createRecurring(tx: Tx, userId: string, input: CreateRecurringInput) {
  await checkRefs(tx, userId, input.type, input.accountId, input.categoryId);
  const today = todayIn(await userTimezone(tx, userId));
  const r = await tx.recurringTransaction.create({
    data: {
      userId,
      type: input.type.toUpperCase() as "INCOME" | "EXPENSE",
      accountId: input.accountId,
      categoryId: input.categoryId ?? null,
      amountMinor: BigInt(input.amountMinor),
      description: input.description,
      dayOfMonth: input.dayOfMonth,
      nextDue: asDate(firstDueOnOrAfter(input.startDate ?? today, input.dayOfMonth))!,
    },
  });
  return toRecurringDto(r, today);
}

export async function updateRecurring(db: Db, userId: string, id: string, input: UpdateRecurringInput) {
  const cur = await findOwned(db, userId, id);
  const type = cur.type.toLowerCase() as "income" | "expense";
  await checkRefs(db, userId, type, input.accountId, input.categoryId);
  if (input.categoryId === undefined && input.accountId === undefined) {
    // nothing to re-check
  }
  const dayChanged = input.dayOfMonth !== undefined && input.dayOfMonth !== cur.dayOfMonth;
  const r = await db.recurringTransaction.update({
    where: { id },
    data: {
      accountId: input.accountId,
      categoryId: input.categoryId,
      amountMinor: input.amountMinor === undefined ? undefined : BigInt(input.amountMinor),
      description: input.description,
      dayOfMonth: input.dayOfMonth,
      active: input.active,
      // Keep the same month, just on the new day.
      nextDue: dayChanged
        ? asDate(firstDueOnOrAfter(`${day(cur.nextDue)!.slice(0, 8)}01`, input.dayOfMonth!))!
        : undefined,
    },
  });
  return toRecurringDto(r, todayIn(await userTimezone(db, userId)));
}

export async function softDeleteRecurring(db: Db, userId: string, id: string) {
  await findOwned(db, userId, id);
  await db.recurringTransaction.update({ where: { id }, data: { deletedAt: new Date() } });
}

/**
 * Moves the template to the next month only if it is still on `dueDate`. That check is the guard against
 * recording a month twice (a double tap, a retry, two tabs): the second caller matches zero rows.
 */
async function advance(tx: Tx, r: RecurringTransaction, dueDate: string) {
  const res = await tx.recurringTransaction.updateMany({
    where: { id: r.id, userId: r.userId, deletedAt: null, nextDue: asDate(dueDate)! },
    data: { nextDue: asDate(nextMonthDue(dueDate, r.dayOfMonth))! },
  });
  if (res.count !== 1)
    throw new AppError("CONFLICT", "That month was already recorded or skipped. Refresh to see what's next.");
}

export async function postRecurring(
  db: Db,
  userId: string,
  id: string,
  input: PostRecurringInput,
): Promise<{ transaction: TransactionDto; recurring: RecurringDto }> {
  return db.$transaction(async (tx) => {
    const r = await findOwned(tx, userId, id);
    await advance(tx, r, input.dueDate);
    const tz = await userTimezone(tx, userId);
    // A bill that is already overdue is recorded on its due date so monthly totals stay right; an early one is recorded now.
    const planned = occurrenceInstant(input.dueDate, "12:00", tz);
    const now = new Date();
    const transaction = await createTransaction(tx, userId, {
      type: r.type.toLowerCase() as "income" | "expense",
      accountId: r.accountId,
      categoryId: r.categoryId,
      amountMinor: input.amountMinor ?? num(r.amountMinor),
      occurredAt: (planned > now ? now : planned).toISOString(),
      description: r.description,
    });
    const fresh = await findOwned(tx, userId, id);
    return { transaction, recurring: toRecurringDto(fresh, todayIn(tz)) };
  });
}

export async function skipRecurring(db: Db, userId: string, id: string, dueDate: string) {
  return db.$transaction(async (tx) => {
    const r = await findOwned(tx, userId, id);
    await advance(tx, r, dueDate);
    return toRecurringDto(await findOwned(tx, userId, id), todayIn(await userTimezone(tx, userId)));
  });
}
