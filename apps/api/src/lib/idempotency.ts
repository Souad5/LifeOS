import { createHash } from "node:crypto";
import type { Db, Tx } from "./db";
import { AppError } from "./errors";

const TTL_MS = 24 * 60 * 60 * 1000;

export const fingerprint = (payload: unknown): string =>
  createHash("sha256")
    .update(JSON.stringify(payload ?? null))
    .digest("hex");

export interface IdempotentResult<T> {
  status: number;
  body: T;
  replayed: boolean;
}

/**
 * Runs `fn` at most once per (userId, key). `fn` receives the transaction client, and its
 * result is stored in the SAME transaction, so either both the business writes and the stored
 * response commit, or neither does. A retry with the same key and payload replays the stored
 * response; the same key with a different payload is rejected.
 */
export async function runIdempotent<T>(
  db: Db,
  opts: { userId: string; key: string; operation: string; payload: unknown },
  fn: (tx: Tx) => Promise<{ status: number; body: T }>,
): Promise<IdempotentResult<T>> {
  const fp = fingerprint({ op: opts.operation, payload: opts.payload });
  return db.$transaction(async (tx) => {
    // ON CONFLICT DO NOTHING; a concurrent insert with the same key blocks until the
    // other transaction commits, after which we see its stored response.
    const inserted = await tx.idempotencyKey.createMany({
      data: [
        {
          userId: opts.userId,
          key: opts.key,
          operation: opts.operation,
          requestFingerprint: fp,
          expiresAt: new Date(Date.now() + TTL_MS),
        },
      ],
      skipDuplicates: true,
    });

    if (inserted.count === 0) {
      const existing = await tx.idempotencyKey.findUnique({
        where: { userId_key: { userId: opts.userId, key: opts.key } },
      });
      if (!existing || existing.requestFingerprint !== fp) {
        throw new AppError(
          "IDEMPOTENCY_KEY_REUSED",
          "This Idempotency-Key was already used with a different request",
        );
      }
      if (existing.responseStatus === null) {
        throw new AppError("CONFLICT", "A request with this Idempotency-Key is still in progress");
      }
      return {
        status: existing.responseStatus,
        body: existing.responseBody as T,
        replayed: true,
      };
    }

    const result = await fn(tx);
    await tx.idempotencyKey.update({
      where: { userId_key: { userId: opts.userId, key: opts.key } },
      data: { responseStatus: result.status, responseBody: result.body as object },
    });
    return { ...result, replayed: false };
  });
}
