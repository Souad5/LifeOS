import { randomUUID } from "node:crypto";
import type {
  CreateTransactionInput,
  CreateTransferInput,
  ListTransactionsQuery,
  TransactionDto,
  UpdateTransactionInput,
} from "@lifeos/shared";
import type { Prisma, Transaction, TxType as DbTxType } from "@prisma/client";
import type { Db, Tx } from "../../lib/db";
import { AppError, notFound } from "../../lib/errors";
import { paginate } from "../../lib/page";
import { findActiveAccount } from "./accounts";
import { findFinanceCategory } from "./categories";
import { bad, lowerType, num } from "./common";

type Client = Db | Tx;

export function toTransactionDto(t: Transaction, counterAccountId: string | null = null): TransactionDto {
  return {
    id: t.id,
    type: lowerType(t.type),
    accountId: t.accountId,
    categoryId: t.categoryId,
    amountMinor: num(t.amountMinor),
    occurredAt: t.occurredAt.toISOString(),
    description: t.description,
    tags: t.tags,
    transferGroupId: t.transferGroupId,
    counterAccountId,
  };
}

/** Income categories for income; expense categories for expenses and refunds. */
async function checkCategory(
  db: Client,
  userId: string,
  type: "income" | "expense" | "refund",
  categoryId: string | null | undefined,
) {
  if (!categoryId) return;
  const c = await findFinanceCategory(db, userId, categoryId);
  const want = type === "income" ? "INCOME" : "EXPENSE";
  if (c.kind !== want)
    throw bad(
      "categoryId",
      `Choose ${want.toLowerCase()} category for ${type === "income" ? "income" : "an expense or refund"}`,
    );
}

export async function createTransaction(
  tx: Tx,
  userId: string,
  input: CreateTransactionInput,
): Promise<TransactionDto> {
  await findActiveAccount(tx, userId, input.accountId);
  await checkCategory(tx, userId, input.type, input.categoryId);
  const t = await tx.transaction.create({
    data: {
      userId,
      accountId: input.accountId,
      type: input.type.toUpperCase() as DbTxType,
      amountMinor: BigInt(input.amountMinor),
      occurredAt: new Date(input.occurredAt),
      categoryId: input.categoryId ?? null,
      description: input.description ?? null,
      tags: input.tags ?? [],
    },
  });
  return toTransactionDto(t);
}

async function findOwned(db: Client, userId: string, id: string): Promise<Transaction> {
  const t = await db.transaction.findFirst({ where: { id, userId, deletedAt: null } });
  if (!t) throw notFound("Transaction");
  return t;
}

const SPECIAL = "This entry belongs to a transfer or debt payment. Change it from there.";

export async function getTransaction(db: Db, userId: string, id: string): Promise<TransactionDto> {
  const t = await findOwned(db, userId, id);
  return (await withCounterparts(db, userId, [t]))[0]!;
}

export async function updateTransaction(
  db: Db,
  userId: string,
  id: string,
  input: UpdateTransactionInput,
): Promise<TransactionDto> {
  const cur = await findOwned(db, userId, id);
  if (cur.transferGroupId || cur.debtPaymentId) throw new AppError("CONFLICT", SPECIAL);
  if (input.accountId && input.accountId !== cur.accountId)
    await findActiveAccount(db, userId, input.accountId);
  const type = cur.type.toLowerCase() as "income" | "expense" | "refund";
  if (input.categoryId !== undefined) await checkCategory(db, userId, type, input.categoryId);
  const t = await db.transaction.update({
    where: { id },
    data: {
      accountId: input.accountId,
      categoryId: input.categoryId,
      amountMinor: input.amountMinor === undefined ? undefined : BigInt(input.amountMinor),
      occurredAt: input.occurredAt ? new Date(input.occurredAt) : undefined,
      description: input.description,
      tags: input.tags,
    },
  });
  return toTransactionDto(t);
}

export async function softDeleteTransaction(db: Db, userId: string, id: string) {
  const cur = await findOwned(db, userId, id);
  if (cur.transferGroupId || cur.debtPaymentId) throw new AppError("CONFLICT", SPECIAL);
  await db.transaction.update({ where: { id }, data: { deletedAt: new Date() } });
}

async function withCounterparts(db: Client, userId: string, rows: Transaction[]): Promise<TransactionDto[]> {
  const groups = [...new Set(rows.map((r) => r.transferGroupId).filter((g): g is string => !!g))];
  const legs = groups.length
    ? await db.transaction.findMany({
        where: { userId, transferGroupId: { in: groups }, deletedAt: null },
        select: { id: true, accountId: true, transferGroupId: true },
      })
    : [];
  return rows.map((r) => {
    const other = r.transferGroupId
      ? legs.find((l) => l.transferGroupId === r.transferGroupId && l.id !== r.id)
      : undefined;
    return toTransactionDto(r, other?.accountId ?? null);
  });
}

export async function listTransactions(db: Db, userId: string, q: ListTransactionsQuery) {
  const type: Prisma.TransactionWhereInput =
    q.type === "transfer"
      ? { type: { in: ["TRANSFER_OUT", "TRANSFER_IN"] } }
      : q.type === "debt_payment"
        ? { type: { in: ["DEBT_PAYMENT_OUT", "DEBT_PAYMENT_IN"] } }
        : q.type
          ? { type: q.type.toUpperCase() as DbTxType }
          : {};
  const where: Prisma.TransactionWhereInput = {
    userId,
    deletedAt: null,
    ...type,
    ...(q.accountId ? { accountId: q.accountId } : {}),
    ...(q.categoryId ? { categoryId: q.categoryId } : {}),
    ...(q.from || q.to
      ? { occurredAt: { gte: q.from ? new Date(q.from) : undefined, lte: q.to ? new Date(q.to) : undefined } }
      : {}),
  };
  const page = await paginate(
    (p) => db.transaction.findMany({ where, orderBy: [{ occurredAt: "desc" }, { id: "asc" }], ...p }),
    q.limit,
    q.cursor,
  );
  return { items: await withCounterparts(db, userId, page.items), nextCursor: page.nextCursor };
}

// ---- transfers --------------------------------------------------------------------------

/** Two linked ledger legs sharing a group id. Neither is income or expense. Written in one transaction. */
export async function createTransfer(
  tx: Tx,
  userId: string,
  input: CreateTransferInput,
): Promise<TransactionDto[]> {
  await findActiveAccount(tx, userId, input.fromAccountId);
  await findActiveAccount(tx, userId, input.toAccountId);
  const groupId = randomUUID();
  const base = {
    userId,
    amountMinor: BigInt(input.amountMinor),
    occurredAt: new Date(input.occurredAt),
    description: input.description ?? null,
    transferGroupId: groupId,
  };
  const out = await tx.transaction.create({
    data: { ...base, accountId: input.fromAccountId, type: "TRANSFER_OUT" },
  });
  const inn = await tx.transaction.create({
    data: { ...base, accountId: input.toAccountId, type: "TRANSFER_IN" },
  });
  return [toTransactionDto(out, input.toAccountId), toTransactionDto(inn, input.fromAccountId)];
}

async function legsOf(db: Client, userId: string, groupId: string) {
  const legs = await db.transaction.findMany({
    where: { userId, transferGroupId: groupId, deletedAt: null },
  });
  const out = legs.find((l) => l.type === "TRANSFER_OUT");
  const inn = legs.find((l) => l.type === "TRANSFER_IN");
  if (!out || !inn) throw notFound("Transfer");
  return { out, inn };
}

export async function updateTransfer(
  db: Db,
  userId: string,
  groupId: string,
  input: {
    fromAccountId?: string;
    toAccountId?: string;
    amountMinor?: number;
    occurredAt?: string;
    description?: string | null;
  },
): Promise<TransactionDto[]> {
  return db.$transaction(async (tx) => {
    const { out, inn } = await legsOf(tx, userId, groupId);
    const from = input.fromAccountId ?? out.accountId;
    const to = input.toAccountId ?? inn.accountId;
    if (from === to) throw bad("toAccountId", "Choose two different accounts");
    if (from !== out.accountId) await findActiveAccount(tx, userId, from);
    if (to !== inn.accountId) await findActiveAccount(tx, userId, to);
    const shared = {
      amountMinor: input.amountMinor === undefined ? undefined : BigInt(input.amountMinor),
      occurredAt: input.occurredAt ? new Date(input.occurredAt) : undefined,
      description: input.description,
    };
    const o = await tx.transaction.update({ where: { id: out.id }, data: { ...shared, accountId: from } });
    const i = await tx.transaction.update({ where: { id: inn.id }, data: { ...shared, accountId: to } });
    return [toTransactionDto(o, to), toTransactionDto(i, from)];
  });
}

export async function deleteTransfer(db: Db, userId: string, groupId: string) {
  await db.$transaction(async (tx) => {
    const { out, inn } = await legsOf(tx, userId, groupId);
    await tx.transaction.updateMany({
      where: { id: { in: [out.id, inn.id] } },
      data: { deletedAt: new Date() },
    });
  });
}
