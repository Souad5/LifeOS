import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

const names = (res: { body: { data: { items: { name: string }[] } } }) =>
  res.body.data.items.map((p) => p.name);

describe("projects", () => {
  it("creates and lists own projects only", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const created = await as(app, a).post("/api/v1/projects").send({ name: "Website" });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ name: "Website", status: "active" });
    await as(app, b).post("/api/v1/projects").send({ name: "Secret" });
    expect(names(await as(app, a).get("/api/v1/projects"))).toEqual(["Website"]);
  });

  it("other owner's project is 404 on get/patch/delete/restore", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const p = (await as(app, a).post("/api/v1/projects").send({ name: "Mine" })).body.data;
    const url = `/api/v1/projects/${p.id}`;
    expect((await as(app, b).get(url)).status).toBe(404);
    expect((await as(app, b).patch(url).send({ name: "x" })).status).toBe(404);
    expect((await as(app, b).delete(url)).status).toBe(404);
    expect((await as(app, b).post(`${url}/restore`)).status).toBe(404);
  });

  it("create with same Idempotency-Key twice returns one project", async () => {
    const a = await makeUser();
    const send = () =>
      as(app, a).post("/api/v1/projects").set("Idempotency-Key", "key-1").send({ name: "Once" });
    const [r1, r2] = [await send(), await send()];
    expect(r1.status).toBe(201);
    expect(r2.body.data.id).toBe(r1.body.data.id);
    expect(await db.project.count()).toBe(1);
    const other = await as(app, a)
      .post("/api/v1/projects")
      .set("Idempotency-Key", "key-1")
      .send({ name: "Different" });
    expect(other.status).toBe(422);
  });

  it("soft-deleted project hidden from list, restorable", async () => {
    const a = await makeUser();
    const p = (await as(app, a).post("/api/v1/projects").send({ name: "Gone" })).body.data;
    expect((await as(app, a).delete(`/api/v1/projects/${p.id}`)).status).toBe(200);
    expect(names(await as(app, a).get("/api/v1/projects"))).toEqual([]);
    expect((await as(app, a).get(`/api/v1/projects/${p.id}`)).status).toBe(404);
    expect((await as(app, a).post(`/api/v1/projects/${p.id}/restore`)).status).toBe(200);
    expect(names(await as(app, a).get("/api/v1/projects"))).toEqual(["Gone"]);
  });

  it("rejects target_date before start_date (create and patch)", async () => {
    const a = await makeUser();
    const bad = await as(app, a)
      .post("/api/v1/projects")
      .send({ name: "p", startDate: "2026-12-01", targetDate: "2026-11-01" });
    expect(bad.status).toBe(400);
    const p = (await as(app, a).post("/api/v1/projects").send({ name: "p", startDate: "2026-12-01" })).body
      .data;
    const patch = await as(app, a).patch(`/api/v1/projects/${p.id}`).send({ targetDate: "2026-11-01" });
    expect(patch.status).toBe(400);
  });

  it("updates fields and status", async () => {
    const a = await makeUser();
    const p = (await as(app, a).post("/api/v1/projects").send({ name: "p" })).body.data;
    const res = await as(app, a).patch(`/api/v1/projects/${p.id}`).send({ status: "paused", name: "q" });
    expect(res.body.data).toMatchObject({ status: "paused", name: "q" });
  });

  it("cursor pagination returns stable pages", async () => {
    const a = await makeUser();
    for (const n of ["p1", "p2", "p3"]) await as(app, a).post("/api/v1/projects").send({ name: n });
    const first = await as(app, a).get("/api/v1/projects?limit=2");
    expect(first.body.data.items).toHaveLength(2);
    expect(first.body.data.nextCursor).toBeTruthy();
    const second = await as(app, a).get(`/api/v1/projects?limit=2&cursor=${first.body.data.nextCursor}`);
    expect(second.body.data.items).toHaveLength(1);
    expect(second.body.data.nextCursor).toBeNull();
    const all = [...first.body.data.items, ...second.body.data.items].map((p: { id: string }) => p.id);
    expect(new Set(all).size).toBe(3);
  });
});
