import type { GoalDto } from "@lifeos/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

type U = Awaited<ReturnType<typeof makeUser>>;
const mk = async (u: U, body: Record<string, unknown> = {}) => {
  const res = await as(app, u)
    .post("/api/v1/goals")
    .send({ title: "Learn Spanish", ...body });
  expect(res.status).toBe(201);
  return res.body.data as GoalDto;
};
const get = async (u: U, id: string) => (await as(app, u).get(`/api/v1/goals/${id}`)).body.data as GoalDto;
const ms = (u: U, id: string, body: Record<string, unknown>) =>
  as(app, u).post(`/api/v1/goals/${id}/milestones`).send(body);

describe("goals CRUD", () => {
  it("creates with defaults: personal, not started, manual 0%", async () => {
    const u = await makeUser();
    const g = await mk(u);
    expect(g).toMatchObject({
      category: "personal",
      status: "not_started",
      priority: "medium",
      progressMethod: "manual",
      completedAt: null,
    });
    expect(g.progress).toMatchObject({ method: "manual", percent: 0 });
    expect(g.milestones).toEqual([]);
    expect(g.nextAction).toBeNull();
  });

  it("validates: blank title, custom category needs a name, measurable needs a target", async () => {
    const u = await makeUser();
    const post = (b: object) => as(app, u).post("/api/v1/goals").send(b);
    expect((await post({ title: " " })).status).toBe(400);
    expect((await post({ title: "x", category: "custom" })).body.error.fields.customCategory).toBeTruthy();
    expect(
      (await post({ title: "x", progressMethod: "measurable" })).body.error.fields.targetValue,
    ).toBeTruthy();
    expect((await post({ title: "x", manualPercent: 101 })).status).toBe(400);
    expect((await post({ title: "x", category: "custom", customCategory: "Faith" })).status).toBe(201);
  });

  it("other owner's goal is 404 on every route, non-UUID too", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const g = await mk(a);
    const url = `/api/v1/goals/${g.id}`;
    expect((await as(app, b).get(url)).status).toBe(404);
    expect((await as(app, b).patch(url).send({ title: "x" })).status).toBe(404);
    expect((await as(app, b).delete(url)).status).toBe(404);
    expect((await as(app, b).post(`${url}/restore`)).status).toBe(404);
    expect((await ms(b, g.id, { title: "m" })).status).toBe(404);
    expect((await as(app, a).get("/api/v1/goals/nope")).status).toBe(404);
    expect((await as(app, b).get("/api/v1/goals")).body.data.items).toEqual([]);
  });

  it("idempotent create, soft delete and restore", async () => {
    const u = await makeUser();
    const send = () => as(app, u).post("/api/v1/goals").set("Idempotency-Key", "g1").send({ title: "Once" });
    const [r1, r2] = [await send(), await send()];
    expect(r2.body.data.id).toBe(r1.body.data.id);
    expect(await db.goal.count()).toBe(1);
    const id = r1.body.data.id;
    await as(app, u).delete(`/api/v1/goals/${id}`);
    expect((await as(app, u).get("/api/v1/goals")).body.data.items).toEqual([]);
    expect((await as(app, u).get(`/api/v1/goals/${id}`)).status).toBe(404);
    expect((await as(app, u).post(`/api/v1/goals/${id}/restore`)).status).toBe(200);
    expect((await as(app, u).get("/api/v1/goals")).body.data.items).toHaveLength(1);
  });

  it("lists with status/category filters and cursor pagination", async () => {
    const u = await makeUser();
    await mk(u, { title: "a", category: "career" });
    await mk(u, { title: "b", category: "learning", status: "in_progress" });
    await mk(u, { title: "c", category: "learning" });
    const l = (qs: string) =>
      as(app, u)
        .get(`/api/v1/goals${qs}`)
        .then((r) => r.body.data);
    expect((await l("?category=learning")).items).toHaveLength(2);
    expect((await l("?status=in_progress")).items.map((g: GoalDto) => g.title)).toEqual(["b"]);
    const p1 = await l("?limit=2");
    const p2 = await l(`?limit=2&cursor=${p1.nextCursor}`);
    expect(new Set([...p1.items, ...p2.items].map((g: GoalDto) => g.id)).size).toBe(3);
    expect((await as(app, u).get("/api/v1/goals?cursor=abc")).status).toBe(400);
  });
});

describe("progress methods", () => {
  it("manual goals report the manual percent and can be updated", async () => {
    const u = await makeUser();
    const g = await mk(u, { manualPercent: 25 });
    expect(g.progress).toMatchObject({ percent: 25 });
    const res = await as(app, u).patch(`/api/v1/goals/${g.id}`).send({ manualPercent: 70 });
    expect(res.body.data.progress.percent).toBe(70);
  });

  it("milestone goals: completing milestones moves progress; reopening moves it back", async () => {
    const u = await makeUser();
    const g = await mk(u, { progressMethod: "milestones", manualPercent: 99 });
    const m1 = (await ms(u, g.id, { title: "Basics" })).body.data;
    await ms(u, g.id, { title: "Intermediate" });
    expect((await get(u, g.id)).progress).toMatchObject({ percent: 0, label: "0 of 2 milestones" });
    const done = await as(app, u)
      .patch(`/api/v1/goals/${g.id}/milestones/${m1.id}`)
      .send({ status: "completed" });
    expect(done.body.data).toMatchObject({ status: "completed" });
    expect(done.body.data.completedAt).toBeTruthy();
    expect((await get(u, g.id)).progress.percent).toBe(50);
    const reopened = await as(app, u)
      .patch(`/api/v1/goals/${g.id}/milestones/${m1.id}`)
      .send({ status: "open" });
    expect(reopened.body.data.completedAt).toBeNull();
    expect((await get(u, g.id)).progress.percent).toBe(0);
  });

  it("measurable goals: updating the current value updates progress, capped at 100%", async () => {
    const u = await makeUser();
    const g = await mk(u, {
      progressMethod: "measurable",
      targetValue: 100000,
      unit: "BDT",
      currentValue: 25000,
    });
    expect(g.progress).toMatchObject({ percent: 25, label: "25000 of 100000 BDT" });
    const res = await as(app, u).patch(`/api/v1/goals/${g.id}`).send({ currentValue: 150000 });
    expect(res.body.data.progress.percent).toBe(100);
  });

  it("a method change takes effect without mixing: old data is ignored, not blended", async () => {
    const u = await makeUser();
    const g = await mk(u, { manualPercent: 80 });
    await ms(u, g.id, { title: "m" });
    const res = await as(app, u).patch(`/api/v1/goals/${g.id}`).send({ progressMethod: "milestones" });
    expect(res.body.data.progress).toMatchObject({ method: "milestones", percent: 0 });
  });
});

describe("status rules", () => {
  it("never auto-completes: all milestones done and the target date passed leave the status alone", async () => {
    const u = await makeUser();
    const g = await mk(u, { progressMethod: "milestones", targetDate: "2020-01-01", status: "in_progress" });
    const m = (await ms(u, g.id, { title: "only" })).body.data;
    await as(app, u).patch(`/api/v1/goals/${g.id}/milestones/${m.id}`).send({ status: "completed" });
    const after = await get(u, g.id);
    expect(after.progress.percent).toBe(100);
    expect(after).toMatchObject({ status: "in_progress", completedAt: null });
  });

  it("completing sets completedAt; moving it back clears it; cancelled/paused have none", async () => {
    const u = await makeUser();
    const g = await mk(u);
    const done = (await as(app, u).patch(`/api/v1/goals/${g.id}`).send({ status: "completed" })).body.data;
    expect(done.completedAt).toBeTruthy();
    const back = (await as(app, u).patch(`/api/v1/goals/${g.id}`).send({ status: "in_progress" })).body.data;
    expect(back.completedAt).toBeNull();
    const paused = (await as(app, u).patch(`/api/v1/goals/${g.id}`).send({ status: "paused" })).body.data;
    expect(paused).toMatchObject({ status: "paused", completedAt: null });
  });

  it("completed goals stay in the list (history is preserved)", async () => {
    const u = await makeUser();
    const g = await mk(u);
    await as(app, u).patch(`/api/v1/goals/${g.id}`).send({ status: "completed" });
    expect((await as(app, u).get("/api/v1/goals")).body.data.items).toHaveLength(1);
  });
});

describe("milestones", () => {
  it("adds in order, edits, deletes, and keeps order by sortOrder", async () => {
    const u = await makeUser();
    const g = await mk(u, { progressMethod: "milestones" });
    const a = (await ms(u, g.id, { title: "A", dueDate: "2026-12-01" })).body.data;
    const b = (await ms(u, g.id, { title: "B" })).body.data;
    expect(b.sortOrder).toBeGreaterThan(a.sortOrder);
    await as(app, u).patch(`/api/v1/goals/${g.id}/milestones/${a.id}`).send({ title: "A2" });
    expect((await get(u, g.id)).milestones.map((m) => m.title)).toEqual(["A2", "B"]);
    expect((await as(app, u).delete(`/api/v1/goals/${g.id}/milestones/${a.id}`)).status).toBe(200);
    expect((await get(u, g.id)).milestones).toHaveLength(1);
    expect((await as(app, u).delete(`/api/v1/goals/${g.id}/milestones/${a.id}`)).status).toBe(404);
  });

  it("a milestone can't be touched through another goal or another owner", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const g1 = await mk(a, { title: "one" });
    const g2 = await mk(a, { title: "two" });
    const m = (await ms(a, g1.id, { title: "m" })).body.data;
    expect(
      (await as(app, a).patch(`/api/v1/goals/${g2.id}/milestones/${m.id}`).send({ title: "x" })).status,
    ).toBe(404);
    expect(
      (await as(app, b).patch(`/api/v1/goals/${g1.id}/milestones/${m.id}`).send({ title: "x" })).status,
    ).toBe(404);
  });

  it("rejects a blank title", async () => {
    const u = await makeUser();
    const g = await mk(u);
    expect((await ms(u, g.id, { title: "  " })).status).toBe(400);
  });
});

describe("linked tasks and next action", () => {
  const task = (u: U, body: Record<string, unknown>) => as(app, u).post("/api/v1/tasks").send(body);

  it("tasks can link to a goal; the goal counts open and completed tasks", async () => {
    const u = await makeUser();
    const g = await mk(u);
    const t1 = (await task(u, { title: "t1", goalId: g.id })).body.data;
    await task(u, { title: "t2", goalId: g.id });
    await task(u, { title: "unlinked" });
    await as(app, u).post(`/api/v1/tasks/${t1.id}/complete`);
    expect((await get(u, g.id)).linkedTasks).toEqual({ open: 1, completed: 1 });
    expect(((await as(app, u).get(`/api/v1/tasks?goalId=${g.id}`)).body.data.items as unknown[]).length).toBe(
      2,
    );
  });

  it("cannot link to another owner's or a deleted goal (404); cancelled tasks are not counted", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const g = await mk(a);
    expect((await task(b, { title: "x", goalId: g.id })).status).toBe(404);
    const t = (await task(a, { title: "c", goalId: g.id })).body.data;
    await as(app, a).post(`/api/v1/tasks/${t.id}/cancel`);
    expect((await get(a, g.id)).linkedTasks).toEqual({ open: 0, completed: 0 });
    await as(app, a).delete(`/api/v1/goals/${g.id}`);
    expect((await task(a, { title: "y", goalId: g.id })).status).toBe(404);
  });

  it("next action is the nearest-due open linked task, else the first open milestone", async () => {
    const u = await makeUser();
    const g = await mk(u, { progressMethod: "milestones" });
    await ms(u, g.id, { title: "First milestone" });
    expect((await get(u, g.id)).nextAction).toMatchObject({ kind: "milestone", title: "First milestone" });
    await task(u, { title: "later", goalId: g.id, dueAt: "2099-02-01T00:00:00.000Z" });
    await task(u, { title: "sooner", goalId: g.id, dueAt: "2099-01-01T00:00:00.000Z" });
    await task(u, { title: "undated", goalId: g.id });
    expect((await get(u, g.id)).nextAction).toMatchObject({ kind: "task", title: "sooner" });
  });

  it("recurring tasks can carry a goal link on every occurrence", async () => {
    const u = await makeUser();
    const g = await mk(u);
    const res = await task(u, {
      title: "Practice",
      goalId: g.id,
      recurrence: { rule: { kind: "daily", count: 3 }, localTime: "09:00" },
    });
    expect(res.status).toBe(201);
    expect(await db.task.count({ where: { goalId: g.id } })).toBe(3);
  });
});
