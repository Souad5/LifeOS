import type { HabitDto } from "@lifeos/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

type U = Awaited<ReturnType<typeof makeUser>>;
const dhakaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
const plus = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const TODAY = () => dhakaToday();

const mk = async (u: U, body: Record<string, unknown> = {}) => {
  const res = await as(app, u)
    .post("/api/v1/habits")
    .send({ title: "Read", ...body });
  expect(res.status).toBe(201);
  return res.body.data as HabitDto;
};
const put = (u: U, id: string, date: string, body: Record<string, unknown> = {}) =>
  as(app, u).put(`/api/v1/habits/${id}/logs/${date}`).send(body);
const get = async (u: U, id: string) => (await as(app, u).get(`/api/v1/habits/${id}`)).body.data;

describe("habits CRUD", () => {
  it("creates with defaults: yes/no, daily, starting today", async () => {
    const u = await makeUser();
    const h = await mk(u);
    expect(h).toMatchObject({
      title: "Read",
      trackingType: "yes_no",
      schedule: { kind: "daily" },
      startDate: TODAY(),
      status: "active",
      todayScheduled: true,
      todayLog: null,
    });
    expect(h.stats.adherence).toBeNull();
  });

  it("rejects bad input: blank title, bad schedule, end before start", async () => {
    const u = await makeUser();
    expect((await as(app, u).post("/api/v1/habits").send({ title: " " })).status).toBe(400);
    expect(
      (
        await as(app, u)
          .post("/api/v1/habits")
          .send({ title: "x", schedule: { kind: "weekdays", days: [9] } })
      ).status,
    ).toBe(400);
    expect(
      (
        await as(app, u)
          .post("/api/v1/habits")
          .send({ title: "x", startDate: "2026-12-02", endDate: "2026-12-01" })
      ).status,
    ).toBe(400);
  });

  it("other owner's habit is 404 everywhere", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const h = await mk(a);
    expect((await as(app, b).get(`/api/v1/habits/${h.id}`)).status).toBe(404);
    expect((await as(app, b).patch(`/api/v1/habits/${h.id}`).send({ title: "x" })).status).toBe(404);
    expect((await as(app, b).delete(`/api/v1/habits/${h.id}`)).status).toBe(404);
    expect((await put(b, h.id, TODAY(), { status: "completed" })).status).toBe(404);
    expect((await as(app, b).get("/api/v1/habits")).body.data).toEqual([]);
  });

  it("idempotent create and soft delete", async () => {
    const u = await makeUser();
    const send = () => as(app, u).post("/api/v1/habits").set("Idempotency-Key", "h1").send({ title: "Once" });
    const [r1, r2] = [await send(), await send()];
    expect(r2.body.data.id).toBe(r1.body.data.id);
    expect(await db.habit.count()).toBe(1);
    await as(app, u).delete(`/api/v1/habits/${r1.body.data.id}`);
    expect((await as(app, u).get("/api/v1/habits")).body.data).toEqual([]);
  });

  it("non-UUID id is 404", async () => {
    const u = await makeUser();
    expect((await as(app, u).get("/api/v1/habits/nope")).status).toBe(404);
  });
});

describe("check-ins", () => {
  it("completing today starts a streak and shows in the DTO", async () => {
    const u = await makeUser();
    const h = await mk(u);
    const res = await put(u, h.id, TODAY(), { status: "completed" });
    expect(res.status).toBe(200);
    const after = await get(u, h.id);
    expect(after.todayLog).toMatchObject({ status: "completed" });
    expect(after.stats).toMatchObject({ currentStreak: 1, bestStreak: 1, completed: 1, adherence: 1 });
  });

  it("a correction replaces the same day's log (one row per habit/day) and recomputes stats", async () => {
    const u = await makeUser();
    const h = await mk(u, { startDate: plus(TODAY(), -2) });
    await put(u, h.id, plus(TODAY(), -1), { status: "completed" });
    await put(u, h.id, plus(TODAY(), -1), { status: "skipped" });
    expect(await db.habitLog.count()).toBe(1);
    const after = await get(u, h.id);
    expect(after.stats).toMatchObject({ skipped: 1, completed: 0 });
  });

  it("numeric habits: below target = incomplete, at target = completed, negative rejected", async () => {
    const u = await makeUser();
    const h = await mk(u, { title: "Water", trackingType: "quantity", targetValue: 8, unit: "glasses" });
    await put(u, h.id, TODAY(), { value: 5 });
    expect((await get(u, h.id)).todayLog).toMatchObject({ status: "incomplete", value: 5 });
    await put(u, h.id, TODAY(), { value: 8 });
    expect((await get(u, h.id)).todayLog).toMatchObject({ status: "completed", value: 8 });
    expect((await put(u, h.id, TODAY(), { value: -1 })).status).toBe(400);
  });

  it("numeric habit requires a value unless skipping", async () => {
    const u = await makeUser();
    const h = await mk(u, { trackingType: "duration", targetValue: 30, unit: "min" });
    expect((await put(u, h.id, TODAY(), {})).status).toBe(400);
    expect((await put(u, h.id, TODAY(), { status: "skipped" })).status).toBe(200);
  });

  it("rejects future dates, dates before the start, and malformed dates", async () => {
    const u = await makeUser();
    const h = await mk(u, { startDate: plus(TODAY(), -3) });
    expect((await put(u, h.id, plus(TODAY(), 1), { status: "completed" })).status).toBe(400);
    expect((await put(u, h.id, plus(TODAY(), -4), { status: "completed" })).status).toBe(400);
    expect((await put(u, h.id, "2026-13-45", { status: "completed" })).status).toBe(400);
    expect((await put(u, h.id, "nope", { status: "completed" })).status).toBe(400);
  });

  it("deleting a log removes it", async () => {
    const u = await makeUser();
    const h = await mk(u);
    await put(u, h.id, TODAY(), { status: "completed" });
    expect((await as(app, u).delete(`/api/v1/habits/${h.id}/logs/${TODAY()}`)).status).toBe(200);
    expect((await get(u, h.id)).todayLog).toBeNull();
    expect((await as(app, u).delete(`/api/v1/habits/${h.id}/logs/${TODAY()}`)).status).toBe(404);
  });

  it("weekday habits: an unscheduled today is flagged and is not a miss", async () => {
    const u = await makeUser();
    const dow = new Date(`${TODAY()}T00:00:00Z`).getUTCDay();
    const other = (dow + 1) % 7;
    const h = await mk(u, { schedule: { kind: "weekdays", days: [other] }, startDate: plus(TODAY(), -1) });
    expect(h.todayScheduled).toBe(false);
    expect(h.stats.missed).toBe(0);
  });

  it("recent has 7 days oldest-first with the logged status", async () => {
    const u = await makeUser();
    const h = await mk(u, { startDate: plus(TODAY(), -6) });
    await put(u, h.id, plus(TODAY(), -2), { status: "completed" });
    const after = await get(u, h.id);
    expect(after.recent).toHaveLength(7);
    expect(after.recent[0].date).toBe(plus(TODAY(), -6));
    expect(after.recent[6].date).toBe(TODAY());
    expect(after.recent[4]).toMatchObject({ date: plus(TODAY(), -2), status: "completed" });
  });

  it("lists logs for a date range", async () => {
    const u = await makeUser();
    const h = await mk(u, { startDate: plus(TODAY(), -3) });
    await put(u, h.id, plus(TODAY(), -3), { status: "completed" });
    await put(u, h.id, TODAY(), { status: "skipped", note: "rest" });
    const res = await as(app, u).get(`/api/v1/habits/${h.id}/logs?from=${plus(TODAY(), -3)}&to=${TODAY()}`);
    expect(res.body.data.map((l: { date: string }) => l.date)).toEqual([plus(TODAY(), -3), TODAY()]);
    expect(res.body.data[1]).toMatchObject({ status: "skipped", note: "rest" });
  });
});
