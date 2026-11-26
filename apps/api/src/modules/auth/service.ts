import argon2 from "argon2";
import type { AuthUser, ChangePasswordInput, LoginInput, SessionInfo, SetupInput } from "@lifeos/shared";
import type { Db } from "../../lib/db";
import { AppError, notFound } from "../../lib/errors";
import { createSession } from "./sessions";

const ARGON_OPTS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
// Verified against when the email is unknown so response time doesn't reveal account existence.
const DUMMY_HASH_PROMISE = argon2.hash("dummy-password-for-timing", ARGON_OPTS);

export const hashPassword = (pw: string) => argon2.hash(pw, ARGON_OPTS);

export const toAuthUser = (u: { id: string; email: string; displayName: string | null }): AuthUser => ({
  id: u.id,
  email: u.email,
  displayName: u.displayName,
});

export async function isSetupRequired(db: Db): Promise<boolean> {
  return (await db.user.count()) === 0;
}

/** Single-user setup: only succeeds while no user exists (serialised with an advisory lock). */
export async function setupOwner(db: Db, input: SetupInput) {
  const passwordHash = await hashPassword(input.password);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(727001)`;
    if ((await tx.user.count()) > 0) {
      throw new AppError("SETUP_COMPLETE", "This LifeOS instance is already set up");
    }
    return tx.user.create({
      data: {
        email: input.email,
        passwordHash,
        displayName: input.displayName ?? null,
        preferences: { create: {} },
      },
    });
  });
}

export async function verifyLogin(db: Db, input: LoginInput) {
  const user = await db.user.findUnique({ where: { email: input.email } });
  const hash = user?.passwordHash ?? (await DUMMY_HASH_PROMISE);
  const valid = await argon2.verify(hash, input.password).catch(() => false);
  if (!user || !valid) throw new AppError("UNAUTHENTICATED", "Incorrect email or password");
  return user;
}

export async function changePassword(
  db: Db,
  opts: { userId: string; currentSessionId: string; ttlDays: number; userAgent?: string },
  input: ChangePasswordInput,
) {
  const user = await db.user.findUnique({ where: { id: opts.userId } });
  if (!user) throw notFound("User");
  const valid = await argon2.verify(user.passwordHash, input.currentPassword).catch(() => false);
  if (!valid) {
    throw new AppError("VALIDATION_ERROR", "Current password is incorrect", {
      currentPassword: "Current password is incorrect",
    });
  }
  const passwordHash = await hashPassword(input.newPassword);
  await db.user.update({ where: { id: user.id }, data: { passwordHash } });
  // Security change: revoke every session (including this one) and issue a fresh one.
  await db.session.updateMany({
    where: { userId: user.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return createSession(db, { userId: user.id, ttlDays: opts.ttlDays, userAgent: opts.userAgent });
}

export async function listSessions(db: Db, userId: string, currentId: string): Promise<SessionInfo[]> {
  const rows = await db.session.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
  });
  return rows.map((s) => ({
    id: s.id,
    createdAt: s.createdAt.toISOString(),
    lastSeenAt: s.lastSeenAt.toISOString(),
    userAgent: s.userAgent,
    current: s.id === currentId,
  }));
}

/** Ownership enforced in the WHERE clause: another user's session id matches nothing. */
export async function revokeSession(db: Db, userId: string, sessionId: string) {
  const { count } = await db.session.updateMany({
    where: { id: sessionId, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (count === 0) throw notFound("Session");
}
