import type { CreateDebtInput, DebtDto } from "@lifeos/shared";
import type { Debt, DebtPayment } from "@prisma/client";
import type { Db, Tx } from "../../lib/db";
import { AppError, notFound } from "../../lib/errors";
import { findActiveAccount } from "./accounts";
import { asDate, bad, day, num } from "./common";

type DebtRow = Debt & { payments: DebtPayment[] };
const include = { payments: { orderBy: { paidAt: "asc" } } } as const;

export function toDebtDto(d: DebtRow): DebtDto {
  const paid = d.payments.reduce((s, p) => s + p.amountMinor, 0n);
  const outstanding = d.originalAmountMinor - paid;
  return {
    id: d.id,
    direction: d.direction.toLowerCase() as DebtDto["direction"],
    counterparty: d.counterparty,
    originalAmountMinor: num(d.originalAmountMinor),
    paidMinor: num(paid),
    outstandingMinor: num(outstanding),
    dueDate: day(d.dueDate),
    status: d.status === "CANCELLED" ? "cancelled" : outstanding <= 0n ? "settled" : "open",
    note: d.note,
    payments: d.payments.map((p) => ({
      id: p.id,
      amountMinor: num(p.amountMinor),
      paidAt: p.paidAt.toISOString(),
      accountId: p.accountId,
      note: p.note,
    })),
  };
}

async function findRow(db: Db | Tx, userId: string, id: string): Promise<DebtRow> {
  const d = await db.debt.findFirst({ where: { id, userId, deletedAt: null }, include });
  if (!d) throw notFound("Debt");
  return d;
}

export async function listDebts(db: Db, userId: string): Promise<DebtDto[]> {
  const rows = await db.debt.findMany({
    where: { userId, deletedAt: null },
    include,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return rows.map(toDebtDto);
}

/**
 * Records a debt. If the money you borrowed was received into an account, it also adds a BORROWED cash-in
 * to that account. Borrowed money is not income.
 */
export async function createDebt(tx: Tx, userId: string, input: CreateDebtInput): Promise<DebtDto> {
  if (input.accountId) await findActiveAccount(tx, userId, input.accountId);
  const d = await tx.debt.create({
    data: {
      userId,
      direction: input.direction.toUpperCase() as never,
      counterparty: input.counterparty,
      originalAmountMinor: BigInt(input.originalAmountMinor),
      dueDate: asDate(input.dueDate) ?? null,
      note: input.note ?? null,
    },
    include,
  });
  if (input.accountId) {
    await tx.transaction.create({
      data: {
        userId,
        accountId: input.accountId,
        type: "BORROWED",
        amountMinor: BigInt(input.originalAmountMinor),
        occurredAt: new Date(input.receivedAt ?? Date.now()),
        description: `Borrowed from ${input.counterparty}`,
        debtId: d.id,
      },
    });
  }
  return toDebtDto(d);
}

export async function updateDebt(
  db: Db,
  userId: string,
  id: string,
  input: { counterparty?: string; dueDate?: string | null; note?: string | null; cancelled?: boolean },
) {
  await findRow(db, userId, id);
  await db.debt.update({
    where: { id },
    data: {
      counterparty: input.counterparty,
      dueDate: asDate(input.dueDate),
      note: input.note,
      status: input.cancelled === undefined ? undefined : input.cancelled ? "CANCELLED" : "OPEN",
    },
  });
  return toDebtDto(await findRow(db, userId, id));
}

export async function softDeleteDebt(db: Db, userId: string, id: string) {
  await findRow(db, userId, id);
  await db.debt.update({ where: { id }, data: { deletedAt: new Date() } });
}

/**
 * Records a repayment. Runs inside the caller's transaction and locks the debt row, so two concurrent
 * repayments can't together exceed what is owed. With an account it also writes a ledger entry
 * (a debt payment: moves cash, but is never income or expense).
 */
export async function addPayment(
  tx: Tx,
  userId: string,
  debtId: string,
  input: { amountMinor: number; paidAt: string; accountId?: string | null; note?: string | null },
): Promise<DebtDto> {
  await tx.$queryRaw`SELECT id FROM debts WHERE id::text = ${debtId} AND user_id::text = ${userId} FOR UPDATE`;
  const debt = await findRow(tx, userId, debtId);
  if (debt.status === "CANCELLED") throw new AppError("CONFLICT", "This debt was cancelled");
  const paid = debt.payments.reduce((s, p) => s + p.amountMinor, 0n);
  const outstanding = debt.originalAmountMinor - paid;
  if (outstanding <= 0n) throw new AppError("CONFLICT", "This debt is already settled");
  const amount = BigInt(input.amountMinor);
  if (amount > outstanding) throw bad("amountMinor", "That is more than the outstanding amount");
  if (input.accountId) await findActiveAccount(tx, userId, input.accountId);

  const payment = await tx.debtPayment.create({
    data: {
      debtId,
      userId,
      amountMinor: amount,
      paidAt: new Date(input.paidAt),
      accountId: input.accountId ?? null,
      note: input.note ?? null,
    },
  });
  if (input.accountId) {
    await tx.transaction.create({
      data: {
        userId,
        accountId: input.accountId,
        type: debt.direction === "OWE" ? "DEBT_PAYMENT_OUT" : "DEBT_PAYMENT_IN",
        amountMinor: amount,
        occurredAt: new Date(input.paidAt),
        description: `${debt.direction === "OWE" ? "Repayment to" : "Repayment from"} ${debt.counterparty}`,
        debtPaymentId: payment.id,
      },
    });
  }
  await tx.debt.update({
    where: { id: debtId },
    data: { status: amount === outstanding ? "SETTLED" : "OPEN" },
  });
  return toDebtDto(await findRow(tx, userId, debtId));
}

/** Removes a repayment and its ledger entry (the cascade), reopening the debt if it had been settled. */
export async function removePayment(
  db: Db,
  userId: string,
  debtId: string,
  paymentId: string,
): Promise<DebtDto> {
  return db.$transaction(async (tx) => {
    await findRow(tx, userId, debtId);
    const p = await tx.debtPayment.findFirst({ where: { id: paymentId, debtId, userId } });
    if (!p) throw notFound("Payment");
    await tx.debtPayment.delete({ where: { id: paymentId } });
    const after = await findRow(tx, userId, debtId);
    if (after.status === "SETTLED") await tx.debt.update({ where: { id: debtId }, data: { status: "OPEN" } });
    return toDebtDto(await findRow(tx, userId, debtId));
  });
}
