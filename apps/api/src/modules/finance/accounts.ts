import type { AccountDto, CreateAccountInput } from "@lifeos/shared";
import type { Account } from "@prisma/client";
import type { Db, Tx } from "../../lib/db";
import { isUniqueViolation } from "../../lib/create";
import { AppError, notFound } from "../../lib/errors";
import { num, SIGN } from "./common";

type Client = Db | Tx;
const DUPLICATE = () =>
  new AppError("CONFLICT", "You already have an account with that name", { name: "Already exists" });

/** Balance = opening balance + signed sum of every active ledger entry. Always derived, never stored. */
export async function balancesFor(
  db: Client,
  userId: string,
  accountIds?: string[],
): Promise<Map<string, bigint>> {
  const rows = await db.transaction.groupBy({
    by: ["accountId", "type"],
    where: { userId, deletedAt: null, ...(accountIds ? { accountId: { in: accountIds } } : {}) },
    _sum: { amountMinor: true },
  });
  const out = new Map<string, bigint>();
  for (const r of rows) {
    const delta = BigInt(SIGN[r.type]) * (r._sum.amountMinor ?? 0n);
    out.set(r.accountId, (out.get(r.accountId) ?? 0n) + delta);
  }
  return out;
}

export const toAccountDto = (a: Account, ledger: bigint): AccountDto => ({
  id: a.id,
  name: a.name,
  type: a.type.toLowerCase() as AccountDto["type"],
  currency: "BDT",
  openingBalanceMinor: num(a.openingBalanceMinor),
  balanceMinor: num(a.openingBalanceMinor + ledger),
  archived: a.archivedAt !== null,
});

export async function listAccounts(db: Db, userId: string, includeArchived = false): Promise<AccountDto[]> {
  const accounts = await db.account.findMany({
    where: { userId, ...(includeArchived ? {} : { archivedAt: null }) },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const balances = await balancesFor(
    db,
    userId,
    accounts.map((a) => a.id),
  );
  return accounts.map((a) => toAccountDto(a, balances.get(a.id) ?? 0n));
}

export async function getAccountDto(db: Client, userId: string, id: string): Promise<AccountDto> {
  const a = await findAccount(db, userId, id);
  return toAccountDto(a, (await balancesFor(db, userId, [id])).get(id) ?? 0n);
}

export async function findAccount(db: Client, userId: string, id: string): Promise<Account> {
  const a = await db.account.findFirst({ where: { id, userId } });
  if (!a) throw notFound("Account");
  return a;
}

/** Owned and not archived: archived accounts keep their history but take no new entries. */
export async function findActiveAccount(db: Client, userId: string, id: string): Promise<Account> {
  const a = await findAccount(db, userId, id);
  if (a.archivedAt) throw new AppError("CONFLICT", `“${a.name}” is archived. Unarchive it to add entries.`);
  return a;
}

export async function createAccount(db: Db, userId: string, input: CreateAccountInput): Promise<AccountDto> {
  try {
    const a = await db.account.create({
      data: {
        userId,
        name: input.name,
        type: input.type.toUpperCase() as never,
        openingBalanceMinor: BigInt(input.openingBalanceMinor ?? 0),
      },
    });
    return toAccountDto(a, 0n);
  } catch (e) {
    throw isUniqueViolation(e) ? DUPLICATE() : e;
  }
}

export async function updateAccount(
  db: Db,
  userId: string,
  id: string,
  input: { name?: string; type?: string; openingBalanceMinor?: number; archived?: boolean },
): Promise<AccountDto> {
  await findAccount(db, userId, id);
  try {
    await db.account.update({
      where: { id },
      data: {
        name: input.name,
        type: input.type?.toUpperCase() as never,
        openingBalanceMinor:
          input.openingBalanceMinor === undefined ? undefined : BigInt(input.openingBalanceMinor),
        archivedAt: input.archived === undefined ? undefined : input.archived ? new Date() : null,
      },
    });
  } catch (e) {
    throw isUniqueViolation(e) ? DUPLICATE() : e;
  }
  return getAccountDto(db, userId, id);
}

export async function deleteAccount(db: Db, userId: string, id: string): Promise<void> {
  await findAccount(db, userId, id);
  const used =
    (await db.transaction.count({ where: { accountId: id } })) +
    (await db.debtPayment.count({ where: { accountId: id } }));
  if (used > 0) throw new AppError("CONFLICT", "This account has history. Archive it instead of deleting.");
  await db.account.delete({ where: { id } });
}
