import { PrismaClient } from "@prisma/client";

export type Db = PrismaClient;
export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

export function createDb(url: string): PrismaClient {
  return new PrismaClient({ datasources: { db: { url } } });
}
