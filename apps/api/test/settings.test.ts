import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

describe("settings", () => {
  it("defaults to Asia/Dhaka, BDT", async () => {
    const u = await makeUser();
    const res = await as(app, u).get("/api/v1/settings");
    expect(res.body.data).toMatchObject({ timezone: "Asia/Dhaka", currency: "BDT", timeFormat: "H12" });
  });

  it("persists valid updates", async () => {
    const u = await makeUser();
    await as(app, u).patch("/api/v1/settings").send({ timezone: "Europe/London", theme: "DARK" });
    const res = await as(app, u).get("/api/v1/settings");
    expect(res.body.data).toMatchObject({ timezone: "Europe/London", theme: "DARK" });
  });

  it("rejects invalid time zones, empty patches and unknown enums", async () => {
    const u = await makeUser();
    const tz = await as(app, u).patch("/api/v1/settings").send({ timezone: "Mars/Olympus" });
    expect(tz.status).toBe(400);
    expect(tz.body.error.fields.timezone).toBeTruthy();
    expect((await as(app, u).patch("/api/v1/settings").send({})).status).toBe(400);
    expect((await as(app, u).patch("/api/v1/settings").send({ theme: "NEON" })).status).toBe(400);
  });

  it("only changes the caller's settings", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    await as(app, a).patch("/api/v1/settings").send({ theme: "DARK" });
    expect((await as(app, b).get("/api/v1/settings")).body.data.theme).toBe("LIGHT");
  });
});

describe("error conventions", () => {
  it("unknown routes and bad JSON use the standard error shape", async () => {
    const u = await makeUser();
    const nf = await as(app, u).get("/api/v1/nope");
    expect(nf.status).toBe(404);
    expect(nf.body.error).toMatchObject({ code: "NOT_FOUND" });
    expect(nf.body.error.requestId).toBeTruthy();
    const bad = await as(app, u)
      .patch("/api/v1/settings")
      .set("Content-Type", "application/json")
      .send("{oops");
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe("VALIDATION_ERROR");
    expect(JSON.stringify(bad.body)).not.toMatch(/SyntaxError|at \w+ \(/);
  });
});
