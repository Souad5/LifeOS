import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import type { MailMessage } from "../src/lib/mailer";
import { buildApp, config, db, makeUser, resetDb } from "./helpers";

const PATH = "/api/v1/internal/attention-emails";
const SECRET = "cron-secret-cron-secret-123";
const sent: MailMessage[] = [];
const opts = { loginRateLimit: { windowMs: 60_000, max: 1000 } };
const app = createApp(
  { config: { ...config, CRON_SECRET: SECRET }, db, mailer: { send: async (m) => void sent.push(m) } },
  opts,
);
const auth = { Authorization: `Bearer ${SECRET}` };

beforeEach(async () => {
  await resetDb();
  sent.length = 0;
});
afterAll(() => db.$disconnect());

const overdueTask = (userId: string, title: string) =>
  db.task.create({ data: { userId, title, dueAt: new Date(Date.now() - 60 * 60_000) } });

describe("attention emails", () => {
  it("is switched off when no CRON_SECRET is configured", async () => {
    const off = createApp({ config: { ...config, CRON_SECRET: undefined }, db }, opts);
    const res = await request(off).get(PATH).set("Authorization", "Bearer anything-at-all-here");
    expect(res.status).toBe(404);
  });

  it("does not run or record anything when no mail provider is configured", async () => {
    const { user } = await makeUser();
    await overdueTask(user.id, "Unsent task");
    const unconfigured = createApp(
      { config: { ...config, CRON_SECRET: SECRET, RESEND_API_KEY: undefined, MAIL_FROM: undefined }, db },
      opts,
    );
    const res = await request(unconfigured).get(PATH).set(auth);
    expect(res.status).toBe(503);
    const prefs = await db.userPreferences.findUnique({ where: { userId: user.id } });
    expect(prefs?.attentionEmailKey ?? null).toBeNull();
  });

  it("rejects a missing or wrong secret", async () => {
    expect((await request(app).get(PATH)).status).toBe(401);
    expect((await request(app).get(PATH).set("Authorization", "Bearer nope")).status).toBe(401);
    expect(sent).toHaveLength(0);
  });

  it("emails once per change in what needs attention, and escapes user text in HTML", async () => {
    const { user } = await makeUser();
    await overdueTask(user.id, "Pay <rent>");

    const first = await request(app).get(PATH).set(auth);
    expect(first.status).toBe(200);
    expect(first.body.data).toEqual({ checked: 1, sent: 1, failed: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe(user.email);
    expect(sent[0]!.subject).toContain("1 item needs your attention");
    expect(sent[0]!.text).toContain("Pay <rent>");
    expect(sent[0]!.text).toContain("Overdue task");
    expect(sent[0]!.html).toContain("Pay &lt;rent&gt;");

    // Same items on the next run: nothing new to say.
    await request(app).get(PATH).set(auth);
    expect(sent).toHaveLength(1);

    // Everything cleared: no email, and the record resets so a new item triggers one.
    await db.task.updateMany({ where: { userId: user.id }, data: { deletedAt: new Date() } });
    const cleared = await request(app).get(PATH).set(auth);
    expect(cleared.body.data.sent).toBe(0);
    const prefs = await db.userPreferences.findUnique({ where: { userId: user.id } });
    expect(prefs?.attentionEmailKey).toBeNull();

    await overdueTask(user.id, "Call the bank");
    const again = await request(app).get(PATH).set(auth);
    expect(again.body.data.sent).toBe(1);
    expect(sent).toHaveLength(2);
  });

  it("does not email users who turned attention emails off", async () => {
    const { user } = await makeUser();
    await db.userPreferences.update({ where: { userId: user.id }, data: { attentionEmails: false } });
    await overdueTask(user.id, "Quiet task");

    const res = await request(app).get(PATH).set(auth);
    expect(res.body.data.sent).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it("leaves the regular app routes unaffected", async () => {
    const res = await request(buildApp()).get("/api/v1/auth/session");
    expect(res.status).toBe(200);
  });
});
