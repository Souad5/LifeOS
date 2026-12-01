import { BD_DISTRICT_CODES } from "@lifeos/shared";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

describe("travel: visited districts", () => {
  it("lists 64 district codes, all unique", () => {
    expect(BD_DISTRICT_CODES).toHaveLength(64);
    expect(new Set(BD_DISTRICT_CODES).size).toBe(64);
  });

  it("starts empty, then marks and unmarks a district", async () => {
    const u = await makeUser();

    const empty = await as(app, u).get("/api/v1/travel/districts");
    expect(empty.body.data).toEqual({ codes: [] });

    const marked = await as(app, u).put("/api/v1/travel/districts/dhaka");
    expect(marked.status).toBe(200);
    expect(marked.body.data.codes).toEqual(["dhaka"]);

    // Marking twice is harmless.
    const again = await as(app, u).put("/api/v1/travel/districts/dhaka");
    expect(again.body.data.codes).toEqual(["dhaka"]);

    const removed = await as(app, u).delete("/api/v1/travel/districts/dhaka");
    expect(removed.body.data.codes).toEqual([]);
  });

  it("rejects a district that is not one of the 64", async () => {
    const u = await makeUser();
    const res = await as(app, u).put("/api/v1/travel/districts/atlantis");
    expect(res.status).toBe(400);
    expect((await as(app, u).get("/api/v1/travel/districts")).body.data.codes).toEqual([]);
  });

  it("keeps each user's visits separate", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    await as(app, a).put("/api/v1/travel/districts/sylhet");
    expect((await as(app, b).get("/api/v1/travel/districts")).body.data.codes).toEqual([]);
    expect((await as(app, a).get("/api/v1/travel/districts")).body.data.codes).toEqual(["sylhet"]);
  });

  it("requires sign-in", async () => {
    const res = await request(app).get("/api/v1/travel/districts");
    expect(res.status).toBe(401);
  });
});
