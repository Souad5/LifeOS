import type { CalendarDto, HolidayDto } from "@lifeos/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

const add = (u: Awaited<ReturnType<typeof makeUser>>, date: string, name: string) =>
  as(app, u).post("/api/v1/holidays").send({ date, name });

describe("weekend setting", () => {
  it("defaults to Friday and Saturday and can be changed or emptied", async () => {
    const u = await makeUser();
    expect((await as(app, u).get("/api/v1/settings")).body.data.weekendDays).toEqual([5, 6]);
    await as(app, u)
      .patch("/api/v1/settings")
      .send({ weekendDays: [0, 6] });
    expect((await as(app, u).get("/api/v1/settings")).body.data.weekendDays).toEqual([0, 6]);
    await as(app, u).patch("/api/v1/settings").send({ weekendDays: [] });
    expect((await as(app, u).get("/api/v1/settings")).body.data.weekendDays).toEqual([]);
  });

  it("rejects out-of-range and repeated days", async () => {
    const u = await makeUser();
    expect(
      (
        await as(app, u)
          .patch("/api/v1/settings")
          .send({ weekendDays: [7] })
      ).status,
    ).toBe(400);
    expect(
      (
        await as(app, u)
          .patch("/api/v1/settings")
          .send({ weekendDays: [5, 5] })
      ).status,
    ).toBe(400);
  });
});

describe("holidays", () => {
  it("adds, lists by year in date order, and deletes", async () => {
    const u = await makeUser();
    expect((await add(u, "2026-12-16", "Victory Day")).status).toBe(201);
    const eid = await add(u, "2026-03-20", "Eid ul-Fitr");
    expect(eid.body.data).toMatchObject({ date: "2026-03-20", name: "Eid ul-Fitr" });
    await add(u, "2027-01-01", "Next year");
    const list = (await as(app, u).get("/api/v1/holidays?year=2026")).body.data as HolidayDto[];
    expect(list.map((h) => h.date)).toEqual(["2026-03-20", "2026-12-16"]);
    expect((await as(app, u).delete(`/api/v1/holidays/${eid.body.data.id}`)).status).toBe(200);
    expect(((await as(app, u).get("/api/v1/holidays?year=2026")).body.data as HolidayDto[]).length).toBe(1);
  });

  it("rejects a second holiday on the same date, bad dates and blank names", async () => {
    const u = await makeUser();
    await add(u, "2026-12-16", "Victory Day");
    const dup = await add(u, "2026-12-16", "Again");
    expect(dup.status).toBe(400);
    expect(dup.body.error.fields.date).toBeTruthy();
    expect((await add(u, "2026-13-40", "x")).status).toBe(400);
    expect((await add(u, "2026-02-30", "x")).status).toBe(400);
    expect((await add(u, "2026-05-01", "   ")).status).toBe(400);
  });

  it("adds Bangladesh fixed-date holidays for a year once, keeping what you already have", async () => {
    const u = await makeUser();
    await add(u, "2026-03-26", "My own name");
    const first = await as(app, u).post("/api/v1/holidays/bd-defaults").send({ year: 2026 });
    expect(first.status).toBe(200);
    expect(first.body.data.added).toBe(6);
    const again = await as(app, u).post("/api/v1/holidays/bd-defaults").send({ year: 2026 });
    expect(again.body.data.added).toBe(0);
    const list = (await as(app, u).get("/api/v1/holidays?year=2026")).body.data as HolidayDto[];
    expect(list).toHaveLength(7);
    expect(list.find((h) => h.date === "2026-03-26")!.name).toBe("My own name");
    expect(list.some((h) => h.date === "2026-12-16")).toBe(true);
  });

  it("is private: other users cannot see or delete your holidays", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const h = await add(a, "2026-12-16", "Victory Day");
    expect(((await as(app, b).get("/api/v1/holidays?year=2026")).body.data as HolidayDto[]).length).toBe(0);
    expect((await as(app, b).delete(`/api/v1/holidays/${h.body.data.id}`)).status).toBe(404);
  });

  it("appears in the calendar view for its range only", async () => {
    const u = await makeUser();
    await add(u, "2026-12-16", "Victory Day");
    await add(u, "2026-12-25", "Christmas Day");
    const c = (await as(app, u).get("/api/v1/calendar?from=2026-12-01&to=2026-12-20")).body
      .data as CalendarDto;
    expect(c.holidays.map((h) => h.name)).toEqual(["Victory Day"]);
  });
});
