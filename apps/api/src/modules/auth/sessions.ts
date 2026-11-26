import { createHash, randomBytes } from "node:crypto";
import type { Db } from "../../lib/db";

export const SESSION_COOKIE = "lifeos_sid";

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession(
  db: Db,
  opts: { userId: string; ttlDays: number; userAgent?: string },
) {
  const token = randomBytes(32).toString("base64url");
  const csrfToken = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + opts.ttlDays * 86_400_000);
  const session = await db.session.create({
    data: {
      userId: opts.userId,
      tokenHash: hashToken(token),
      csrfToken,
      userAgent: opts.userAgent?.slice(0, 300),
      expiresAt,
    },
  });
  return { token, session, expiresAt };
}

export async function findActiveSession(db: Db, token: string) {
  const session = await db.session.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!session || session.revokedAt || session.expiresAt <= new Date()) return null;
  return session;
}
