import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db, makeUser, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

const task = (userId: string, over: Record<string, unknown> = {}) => ({
  userId,
  title: "t",
  ...over,
});

describe("planning schema", () => {
  it("rejects completed task without completed_at", async () => {
    const { user } = await makeUser();
    await expect(db.task.create({ data: task(user.id, { status: "COMPLETED" }) })).rejects.toThrow();
    await expect(
      db.task.create({ data: task(user.id, { status: "TODO", completedAt: new Date() }) }),
    ).rejects.toThrow();
    await expect(
      db.task.create({ data: task(user.id, { status: "COMPLETED", completedAt: new Date() }) }),
    ).resolves.toBeTruthy();
  });

  it("rejects scheduled end not after start", async () => {
    const { user } = await makeUser();
    const t = new Date("2026-11-27T04:00:00Z");
    await expect(
      db.task.create({ data: task(user.id, { scheduledStartAt: t, scheduledEndAt: t }) }),
    ).rejects.toThrow();
  });

  it("rejects duplicate (series_id, occurrence_date)", async () => {
    const { user } = await makeUser();
    const series = await db.taskSeries.create({
      data: {
        userId: user.id,
        rule: { kind: "daily" },
        timezone: "Asia/Dhaka",
        localTime: "09:00",
        startDate: new Date("2026-11-26"),
        template: {},
      },
    });
    const occ = { seriesId: series.id, occurrenceDate: new Date("2026-11-27") };
    await db.task.create({ data: task(user.id, occ) });
    await expect(db.task.create({ data: task(user.id, occ) })).rejects.toThrow();
  });

  it("rejects case-insensitive duplicate category name per user", async () => {
    const { user } = await makeUser();
    await db.category.create({ data: { userId: user.id, name: "Work" } });
    await expect(db.category.create({ data: { userId: user.id, name: "work" } })).rejects.toThrow();
  });

  it("allows same category name for different users", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    await db.category.create({ data: { userId: a.user.id, name: "Work" } });
    await expect(db.category.create({ data: { userId: b.user.id, name: "Work" } })).resolves.toBeTruthy();
  });
});
