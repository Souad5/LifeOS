import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

describe("categories", () => {
  it("creates and lists only own categories", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const created = await as(app, a).post("/api/v1/categories").send({ name: "  Work " });
    expect(created.status).toBe(201);
    expect(created.body.data.name).toBe("Work");
    await as(app, b).post("/api/v1/categories").send({ name: "Home" });
    const list = await as(app, a).get("/api/v1/categories");
    expect(list.body.data.items.map((c: { name: string }) => c.name)).toEqual(["Work"]);
  });

  it("duplicate category name is 409", async () => {
    const a = await makeUser();
    await as(app, a).post("/api/v1/categories").send({ name: "Work" });
    const dup = await as(app, a).post("/api/v1/categories").send({ name: "work" });
    expect(dup.status).toBe(409);
  });

  it("other owner's category is 404 on patch/delete", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const c = (await as(app, a).post("/api/v1/categories").send({ name: "Work" })).body.data;
    expect((await as(app, b).patch(`/api/v1/categories/${c.id}`).send({ name: "x" })).status).toBe(404);
    expect((await as(app, b).delete(`/api/v1/categories/${c.id}`)).status).toBe(404);
  });

  it("deleting a category in use is 409; unused is deleted", async () => {
    const a = await makeUser();
    const c = (await as(app, a).post("/api/v1/categories").send({ name: "Work" })).body.data;
    await db.task.create({ data: { userId: a.user.id, title: "t", categoryId: c.id } });
    expect((await as(app, a).delete(`/api/v1/categories/${c.id}`)).status).toBe(409);
    const d = (await as(app, a).post("/api/v1/categories").send({ name: "Spare" })).body.data;
    expect((await as(app, a).delete(`/api/v1/categories/${d.id}`)).status).toBe(200);
  });

  it("requires authentication", async () => {
    const res = await (await import("supertest")).default(app).get("/api/v1/categories");
    expect(res.status).toBe(401);
  });
});
