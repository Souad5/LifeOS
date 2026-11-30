import request from "supertest";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import { createDb } from "../src/lib/db";
import { hashPassword } from "../src/modules/auth/service";
import { createSession } from "../src/modules/auth/sessions";
import type { MailMessage } from "../src/lib/mailer";

export const config = loadConfig({
  ...process.env,
  NODE_ENV: "test",
  SESSION_SECRET: "test-secret-test-secret-test-secret-123",
  WEB_ORIGIN: "http://localhost:5173",
});
export const db = createDb(config.DATABASE_URL);

/** Every email the app tried to send during a test. Cleared by each test file that needs it. */
export const sentMail: MailMessage[] = [];

export const buildApp = (opts?: Parameters<typeof createApp>[1]) =>
  createApp(
    { config, db, mailer: { send: async (m) => void sentMail.push(m) } },
    opts ?? { loginRateLimit: { windowMs: 60_000, max: 1000 } },
  );

export async function resetDb() {
  await db.$executeRawUnsafe(
    'TRUNCATE TABLE "office_days","password_reset_codes","recurring_transactions","holidays","calendar_events","savings_contributions","savings_goals","debt_payments","debts","budgets","transactions","finance_categories","accounts","milestones","goals","habit_logs","habits","tasks","task_series","projects","categories","idempotency_keys","sessions","user_preferences","users" RESTART IDENTITY CASCADE',
  );
}

export const OWNER = { email: "owner@example.test", password: "correct horse battery" };

/** Creates a user directly in the DB and returns an authenticated supertest agent. */
export async function makeUser(email = OWNER.email, password = OWNER.password) {
  const user = await db.user.create({
    data: { email, passwordHash: await hashPassword(password), preferences: { create: {} } },
  });
  const { token, session } = await createSession(db, { userId: user.id, ttlDays: 1 });
  return { user, session, cookie: `lifeos_sid=${token}`, csrf: session.csrfToken };
}

/** Shorthand for an authenticated request with cookie + CSRF token. */
export function as(app: ReturnType<typeof buildApp>, u: { cookie: string; csrf: string }) {
  const wrap = (r: request.Test) => r.set("Cookie", u.cookie).set("X-CSRF-Token", u.csrf);
  return {
    get: (url: string) => wrap(request(app).get(url)),
    post: (url: string) => wrap(request(app).post(url)),
    patch: (url: string) => wrap(request(app).patch(url)),
    delete: (url: string) => wrap(request(app).delete(url)),
    put: (url: string) => wrap(request(app).put(url)),
  };
}
