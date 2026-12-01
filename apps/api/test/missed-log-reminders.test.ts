import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { MailMessage } from "../src/lib/mailer";
import { sendMissedLogReminders, startOfLocalDay } from "../src/modules/attention/reminders";
import { db, makeUser, resetDb } from "./helpers";

// Dhaka is UTC+6. 2026-12-01 22:00 Dhaka = 16:00 UTC; 20:00 Dhaka = 14:00 UTC.
const NINE_PM_DHAKA = new Date("2026-12-01T15:30:00Z"); // 21:30 Dhaka
const EIGHT_PM_DHAKA = new Date("2026-12-01T14:00:00Z"); // 20:00 Dhaka
const sent: MailMessage[] = [];
const mailer = { send: async (m: MailMessage) => void sent.push(m) };
const run = (now: Date) => sendMissedLogReminders({ db, mailer, webOrigin: "https://example.test" }, now);

beforeEach(async () => {
  await resetDb();
  sent.length = 0;
});
afterAll(() => db.$disconnect());

const taskCreatedAt = (userId: string, createdAt: Date) =>
  db.task.create({ data: { userId, title: "Logged earlier", createdAt } });

describe("missed-log reminders", () => {
  it("finds the start of the local day in the user's timezone", () => {
    // 2026-12-01 00:00 Dhaka is 2026-11-30 18:00 UTC.
    expect(startOfLocalDay("2026-12-01", "Asia/Dhaka").toISOString()).toBe("2026-11-30T18:00:00.000Z");
  });

  it("emails once in the evening when nothing was logged today", async () => {
    const { user } = await makeUser();
    await taskCreatedAt(user.id, new Date("2026-11-28T05:00:00Z"));

    const first = await run(NINE_PM_DHAKA);
    expect(first).toEqual({ checked: 1, sent: 1, failed: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe(user.email);
    expect(sent[0]!.subject).toContain("nothing logged today");

    // Same day, later run: no second email.
    await run(new Date("2026-12-01T16:30:00Z"));
    expect(sent).toHaveLength(1);

    const prefs = await db.userPreferences.findUnique({ where: { userId: user.id } });
    expect(prefs?.missedLogReminderDate).toBe("2026-12-01");
  });

  it("waits until the evening", async () => {
    const { user } = await makeUser();
    await taskCreatedAt(user.id, new Date("2026-11-28T05:00:00Z"));

    expect((await run(EIGHT_PM_DHAKA)).sent).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it("does not email when something was logged today", async () => {
    const { user } = await makeUser();
    await taskCreatedAt(user.id, new Date("2026-11-28T05:00:00Z"));
    await taskCreatedAt(user.id, new Date("2026-12-01T10:00:00Z")); // 16:00 Dhaka today

    expect((await run(NINE_PM_DHAKA)).sent).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it("does not email a brand-new account that has never logged anything", async () => {
    await makeUser();
    expect((await run(NINE_PM_DHAKA)).sent).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it("respects the attention email switch", async () => {
    const { user } = await makeUser();
    await db.userPreferences.update({ where: { userId: user.id }, data: { attentionEmails: false } });
    await taskCreatedAt(user.id, new Date("2026-11-28T05:00:00Z"));

    expect((await run(NINE_PM_DHAKA)).sent).toBe(0);
    expect(sent).toHaveLength(0);
  });
});
