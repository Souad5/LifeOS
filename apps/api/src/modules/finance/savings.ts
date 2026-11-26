import type { SavingsGoalDto } from "@lifeos/shared";
import type { SavingsContribution, SavingsGoal } from "@prisma/client";
import type { Db } from "../../lib/db";
import { notFound } from "../../lib/errors";
import { asDate, day, num } from "./common";

type Row = SavingsGoal & { contributions: SavingsContribution[] };
const include = { contributions: { orderBy: { contributedAt: "asc" } } } as const;

/** Saved = the sum of explicit contributions, never "income minus expenses". */
export function toSavingsDto(g: Row): SavingsGoalDto {
  const saved = g.contributions.reduce((s, c) => s + c.amountMinor, 0n);
  const pct = Number((saved * 100n) / g.targetAmountMinor);
  return {
    id: g.id,
    name: g.name,
    targetAmountMinor: num(g.targetAmountMinor),
    savedMinor: num(saved),
    percent: Math.min(100, pct),
    targetDate: day(g.targetDate),
    contributions: g.contributions.map((c) => ({
      id: c.id,
      amountMinor: num(c.amountMinor),
      contributedAt: c.contributedAt.toISOString(),
      note: c.note,
    })),
  };
}

async function findRow(db: Db, userId: string, id: string): Promise<Row> {
  const g = await db.savingsGoal.findFirst({ where: { id, userId, deletedAt: null }, include });
  if (!g) throw notFound("Savings goal");
  return g;
}

export async function listSavings(db: Db, userId: string) {
  const rows = await db.savingsGoal.findMany({
    where: { userId, deletedAt: null },
    include,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return rows.map(toSavingsDto);
}

export async function createSavings(
  db: Db,
  userId: string,
  input: { name: string; targetAmountMinor: number; targetDate?: string | null },
) {
  const g = await db.savingsGoal.create({
    data: {
      userId,
      name: input.name,
      targetAmountMinor: BigInt(input.targetAmountMinor),
      targetDate: asDate(input.targetDate) ?? null,
    },
    include,
  });
  return toSavingsDto(g);
}

export async function updateSavings(
  db: Db,
  userId: string,
  id: string,
  input: { name?: string; targetAmountMinor?: number; targetDate?: string | null },
) {
  await findRow(db, userId, id);
  await db.savingsGoal.update({
    where: { id },
    data: {
      name: input.name,
      targetAmountMinor: input.targetAmountMinor === undefined ? undefined : BigInt(input.targetAmountMinor),
      targetDate: asDate(input.targetDate),
    },
  });
  return toSavingsDto(await findRow(db, userId, id));
}

export async function softDeleteSavings(db: Db, userId: string, id: string) {
  await findRow(db, userId, id);
  await db.savingsGoal.update({ where: { id }, data: { deletedAt: new Date() } });
}

export async function addContribution(
  db: Db,
  userId: string,
  id: string,
  input: { amountMinor: number; contributedAt: string; note?: string | null },
) {
  await findRow(db, userId, id);
  const c = await db.savingsContribution.create({
    data: {
      savingsGoalId: id,
      userId,
      amountMinor: BigInt(input.amountMinor),
      contributedAt: new Date(input.contributedAt),
      note: input.note ?? null,
    },
  });
  return {
    id: c.id,
    amountMinor: num(c.amountMinor),
    contributedAt: c.contributedAt.toISOString(),
    note: c.note,
  };
}

export async function removeContribution(db: Db, userId: string, id: string, contributionId: string) {
  await findRow(db, userId, id);
  const res = await db.savingsContribution.deleteMany({
    where: { id: contributionId, savingsGoalId: id, userId },
  });
  if (res.count === 0) throw notFound("Contribution");
}
