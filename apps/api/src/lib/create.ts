import type { Request } from "express";
import { IDEMPOTENCY_HEADER } from "@lifeos/shared";
import type { Db, Tx } from "./db";
import { AppError } from "./errors";
import { runIdempotent } from "./idempotency";

/**
 * Runs a create. With an Idempotency-Key header it is replay-safe (see runIdempotent);
 * without one it simply runs in a transaction.
 */
export async function createOnce<T>(
  db: Db,
  req: Request,
  operation: string,
  payload: unknown,
  fn: (tx: Tx) => Promise<T>,
): Promise<{ status: number; body: T }> {
  const key = req.header(IDEMPOTENCY_HEADER);
  const userId = req.auth!.userId;
  if (key) {
    if (key.length > 200) throw new AppError("VALIDATION_ERROR", "Idempotency-Key is too long");
    const r = await runIdempotent(db, { userId, key, operation, payload }, async (tx) => ({
      status: 201,
      body: await fn(tx),
    }));
    return { status: r.status, body: r.body };
  }
  return { status: 201, body: await db.$transaction((tx) => fn(tx)) };
}

export const isUniqueViolation = (e: unknown): boolean =>
  typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";
