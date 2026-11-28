import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

type U = Awaited<ReturnType<typeof makeUser>>;
const mk = async (u: U, body: Record<string, unknown>) => {
  const res = await as(app, u).post("/api/v1/tasks").send(body);
  expect(res.status).toBe(201);
  return res.body.data as { id: string; [k: string]: unknown };
};
const list = async (u: U, qs = "") =>
  (await as(app, u).get(`/api/v1/tasks${qs}`)).body.data.items as {
    id: string;
    title: string;
    overdue: boolean;
  }[];
const PAST = "2020-01-01T00:00:00.000Z";
const FUTURE = "2099-01-01T00:00:00.000Z";

describe("task lifecycle", () => {
  it("create sets defaults todo/medium", async () => {
    const u = await makeUser();
    const t = await mk(u, { title: "  Pay rent " });
    expect(t).toMatchObject({ title: "Pay rent", status: "todo", priority: "medium", completedAt: null });
  });

  it("complete sets completedAt; reopen clears it; cancel leaves completedAt null", async () => {
    const u = await makeUser();
    const t = await mk(u, { title: "a" });
    const done = (await as(app, u).post(`/api/v1/tasks/${t.id}/complete`)).body.data;
    expect(done.status).toBe("completed");
    expect(done.completedAt).toBeTruthy();
    const re = (await as(app, u).post(`/api/v1/tasks/${t.id}/reopen`)).body.data;
    expect(re).toMatchObject({ status: "todo", completedAt: null });
    const cancelled = (await as(app, u).post(`/api/v1/tasks/${t.id}/cancel`)).body.data;
    expect(cancelled).toMatchObject({ status: "cancelled", completedAt: null });
    expect((await as(app, u).post(`/api/v1/tasks/${t.id}/complete`)).status).toBe(409);
  });

  it("cancelled is not returned by status=completed filter", async () => {
    const u = await makeUser();
    const a = await mk(u, { title: "done" });
    const b = await mk(u, { title: "nope" });
    await as(app, u).post(`/api/v1/tasks/${a.id}/complete`);
    await as(app, u).post(`/api/v1/tasks/${b.id}/cancel`);
    expect((await list(u, "?status=completed")).map((t) => t.title)).toEqual(["done"]);
    expect((await list(u, "?status=cancelled")).map((t) => t.title)).toEqual(["nope"]);
  });

  it("status cannot be set to completed/cancelled through PATCH", async () => {
    const u = await makeUser();
    const t = await mk(u, { title: "a" });
    expect((await as(app, u).patch(`/api/v1/tasks/${t.id}`).send({ status: "completed" })).status).toBe(400);
    expect(
      (await as(app, u).patch(`/api/v1/tasks/${t.id}`).send({ status: "in_progress" })).body.data.status,
    ).toBe("in_progress");
  });

  it("rescheduling updates the same task id", async () => {
    const u = await makeUser();
    const t = await mk(u, { title: "a", dueAt: FUTURE });
    const res = await as(app, u).patch(`/api/v1/tasks/${t.id}`).send({ dueAt: "2099-02-01T00:00:00.000Z" });
    expect(res.body.data.id).toBe(t.id);
    expect(res.body.data.dueAt).toBe("2099-02-01T00:00:00.000Z");
    expect(await db.task.count()).toBe(1);
  });
});

describe("overdue", () => {
  it("is true only for open tasks past due; completed/cancelled never overdue", async () => {
    const u = await makeUser();
    const open = await mk(u, { title: "open-late", dueAt: PAST });
    await mk(u, { title: "open-future", dueAt: FUTURE });
    await mk(u, { title: "no-due" });
    const done = await mk(u, { title: "done-late", dueAt: PAST });
    const can = await mk(u, { title: "cancel-late", dueAt: PAST });
    await as(app, u).post(`/api/v1/tasks/${done.id}/complete`);
    await as(app, u).post(`/api/v1/tasks/${can.id}/cancel`);
    const all = await list(u);
    expect(all.filter((t) => t.overdue).map((t) => t.id)).toEqual([open.id]);
    expect((await list(u, "?overdue=true")).map((t) => t.id)).toEqual([open.id]);
    expect(await list(u, "?overdue=false")).toHaveLength(4);
  });
});

describe("ownership and linking", () => {
  it("other owner's task is 404 on every route", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const t = await mk(a, { title: "mine" });
    const url = `/api/v1/tasks/${t.id}`;
    expect((await as(app, b).get(url)).status).toBe(404);
    expect((await as(app, b).patch(url).send({ title: "x" })).status).toBe(404);
    expect((await as(app, b).delete(url)).status).toBe(404);
    for (const a2 of ["complete", "reopen", "cancel", "restore"]) {
      expect((await as(app, b).post(`${url}/${a2}`)).status).toBe(404);
    }
    expect(await list(b)).toEqual([]);
  });

  it("cannot link another owner's project/category, or a soft-deleted project (404)", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const proj = (await as(app, a).post("/api/v1/projects").send({ name: "P" })).body.data;
    const cat = (await as(app, a).post("/api/v1/categories").send({ name: "C" })).body.data;
    expect((await as(app, b).post("/api/v1/tasks").send({ title: "x", projectId: proj.id })).status).toBe(
      404,
    );
    expect((await as(app, b).post("/api/v1/tasks").send({ title: "x", categoryId: cat.id })).status).toBe(
      404,
    );
    const mine = await mk(b, { title: "y" });
    expect((await as(app, b).patch(`/api/v1/tasks/${mine.id}`).send({ projectId: proj.id })).status).toBe(
      404,
    );
    await as(app, a).delete(`/api/v1/projects/${proj.id}`);
    expect((await as(app, a).post("/api/v1/tasks").send({ title: "z", projectId: proj.id })).status).toBe(
      404,
    );
  });

  it("links own project and category, and filters by them", async () => {
    const a = await makeUser();
    const proj = (await as(app, a).post("/api/v1/projects").send({ name: "P" })).body.data;
    const cat = (await as(app, a).post("/api/v1/categories").send({ name: "C" })).body.data;
    await mk(a, { title: "in", projectId: proj.id, categoryId: cat.id });
    await mk(a, { title: "out" });
    expect((await list(a, `?projectId=${proj.id}`)).map((t) => t.title)).toEqual(["in"]);
    expect((await list(a, `?categoryId=${cat.id}`)).map((t) => t.title)).toEqual(["in"]);
  });

  it("non-UUID ids are 404, not 500", async () => {
    const a = await makeUser();
    expect((await as(app, a).get("/api/v1/tasks/not-a-uuid")).status).toBe(404);
    expect((await as(app, a).get("/api/v1/projects/not-a-uuid")).status).toBe(404);
  });

  it("requires authentication", async () => {
    expect((await request(app).get("/api/v1/tasks")).status).toBe(401);
  });
});

describe("validation", () => {
  it("whitespace title is 400 with a field error", async () => {
    const u = await makeUser();
    const res = await as(app, u).post("/api/v1/tasks").send({ title: "   " });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.title).toBeTruthy();
  });

  it("malformed cursor is 400, not 500 (tasks and projects)", async () => {
    const u = await makeUser();
    expect((await as(app, u).get("/api/v1/tasks?cursor=abc")).status).toBe(400);
    expect((await as(app, u).get("/api/v1/projects?cursor=abc")).status).toBe(400);
  });

  it("limit above 100 is 400", async () => {
    const u = await makeUser();
    expect((await as(app, u).get("/api/v1/tasks?limit=100000")).status).toBe(400);
  });

  it("scheduledEndAt not after scheduledStartAt is 400 on patch too", async () => {
    const u = await makeUser();
    const t = await mk(u, { title: "a", scheduledStartAt: "2099-01-01T10:00:00.000Z" });
    const res = await as(app, u)
      .patch(`/api/v1/tasks/${t.id}`)
      .send({ scheduledEndAt: "2099-01-01T09:00:00.000Z" });
    expect(res.status).toBe(400);
  });
});

describe("listing", () => {
  it("sort by -dueAt paginates without duplicates", async () => {
    const u = await makeUser();
    for (let i = 1; i <= 5; i++) await mk(u, { title: `t${i}`, dueAt: `2099-01-0${i}T00:00:00.000Z` });
    await mk(u, { title: "no-due" });
    const p1 = (await as(app, u).get("/api/v1/tasks?sort=-dueAt&limit=3")).body.data;
    const p2 = (await as(app, u).get(`/api/v1/tasks?sort=-dueAt&limit=3&cursor=${p1.nextCursor}`)).body.data;
    const ids = [...p1.items, ...p2.items].map((t: { id: string }) => t.id);
    expect(new Set(ids).size).toBe(6);
    expect(p2.nextCursor).toBeNull();
    expect(p1.items.map((t: { title: string }) => t.title).slice(0, 2)).toEqual(["t5", "t4"]);
  });

  it("q matches title and description case-insensitively", async () => {
    const u = await makeUser();
    await mk(u, { title: "Buy Milk" });
    await mk(u, { title: "other", description: "remember the MILK" });
    await mk(u, { title: "unrelated" });
    expect((await list(u, "?q=milk")).map((t) => t.title).sort()).toEqual(["Buy Milk", "other"]);
  });

  it("filters by priority and due range", async () => {
    const u = await makeUser();
    await mk(u, { title: "hi", priority: "high", dueAt: "2099-01-05T00:00:00.000Z" });
    await mk(u, { title: "lo", priority: "low", dueAt: "2099-03-05T00:00:00.000Z" });
    expect((await list(u, "?priority=high")).map((t) => t.title)).toEqual(["hi"]);
    expect(
      (await list(u, "?dueFrom=2099-02-01T00:00:00.000Z&dueTo=2099-04-01T00:00:00.000Z")).map((t) => t.title),
    ).toEqual(["lo"]);
  });
});

describe("soft delete and idempotency", () => {
  it("soft delete hides, restore returns", async () => {
    const u = await makeUser();
    const t = await mk(u, { title: "a" });
    expect((await as(app, u).delete(`/api/v1/tasks/${t.id}`)).status).toBe(200);
    expect(await list(u)).toEqual([]);
    expect((await as(app, u).get(`/api/v1/tasks/${t.id}`)).status).toBe(404);
    expect((await as(app, u).post(`/api/v1/tasks/${t.id}/restore`)).status).toBe(200);
    expect((await list(u)).map((x) => x.id)).toEqual([t.id]);
    expect(await db.task.count()).toBe(1);
  });

  it("idempotent create", async () => {
    const u = await makeUser();
    const send = () => as(app, u).post("/api/v1/tasks").set("Idempotency-Key", "k1").send({ title: "once" });
    const [r1, r2] = [await send(), await send()];
    expect(r2.body.data.id).toBe(r1.body.data.id);
    expect(await db.task.count()).toBe(1);
  });
});
