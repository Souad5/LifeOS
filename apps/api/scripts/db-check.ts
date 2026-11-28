/**
 * Checks the database the app is configured for (DATABASE_URL, with .env.local overriding .env):
 *  1. it is reachable and which server it is,
 *  2. every Prisma migration has been applied,
 *  3. it can write: inserts a user + a task inside a transaction and rolls it back, leaving no data behind.
 * Usage: pnpm db:check
 */
import "../src/env";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const host = new URL(url).host;
const db = new PrismaClient({ datasources: { db: { url } } });

class Rollback extends Error {}

async function main() {
  console.log(`host: ${host}`);
  const [{ version }] = await db.$queryRaw<{ version: string }[]>`SELECT version()`;
  console.log(`reachable: ${version.split(" ").slice(0, 2).join(" ")}`);

  const expected = readdirSync(fileURLToPath(new URL("../prisma/migrations", import.meta.url)), {
    withFileTypes: true,
  }).filter((d) => d.isDirectory()).length;
  const applied = await db.$queryRaw<
    { n: bigint }[]
  >`SELECT count(*) AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
  console.log(`migrations applied: ${applied[0]!.n} of ${expected}`);
  if (Number(applied[0]!.n) !== expected)
    throw new Error("Not all migrations are applied. Run: pnpm db:deploy");

  const tables = await db.$queryRaw<
    { n: bigint }[]
  >`SELECT count(*) AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`;
  console.log(`public tables: ${tables[0]!.n}`);

  try {
    await db.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { email: "db-check@example.invalid", passwordHash: "x" } });
      const task = await tx.task.create({ data: { userId: user.id, title: "db-check" } });
      const back = await tx.task.findUniqueOrThrow({ where: { id: task.id } });
      console.log(`write + read inside a transaction: ok (task ${back.title})`);
      throw new Rollback();
    });
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
  const leftover = await db.user.count({ where: { email: "db-check@example.invalid" } });
  console.log(`rolled back, leftover rows: ${leftover}`);
  if (leftover !== 0) throw new Error("check data was not rolled back");
  console.log("OK");
}

main()
  .catch((e) => {
    console.error("FAILED:", (e as Error).message.replace(/postgres(ql)?:\/\/[^\s]+/g, "postgres://***"));
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
