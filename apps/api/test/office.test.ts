import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { officeMonth } from "../src/modules/office/service";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

const set = (u: Awaited<ReturnType<typeof makeUser>>, date: string, status: string | null) =>
  as(app, u).put("/api/v1/office/days").send({ date, status });

describe("office days", () => {
  it("records, changes and clears a day", async () => {
    const u = await makeUser();
    expect((await set(u, "2026-11-09", "OFFICE")).body.data).toEqual({ date: "2026-11-09", status: "OFFICE" });
    expect((await set(u, "2026-11-09", "HOME")).body.data.status).toBe("HOME");
    expect((await set(u, "2026-11-09", null)).body.data).toEqual({ date: "2026-11-09", status: null });
    expect(await db.officeDay.count({ where: { userId: u.user.id } })).toBe(0);
  });

  it("rejects an unknown status, a fake date and a bad month", async () => {
    const u = await makeUser();
    expect((await set(u, "2026-11-09", "GYM")).status).toBe(400);
    expect((await set(u, "2026-02-31", "OFFICE")).status).toBe(400);
    expect((await as(app, u).get("/api/v1/office?month=2026-13")).status).toBe(400);
  });

  it("sets the weekly target within 1 to 7", async () => {
    const u = await makeUser();
    expect((await as(app, u).put("/api/v1/office/target").send({ perWeek: 4 })).body.data).toEqual({ perWeek: 4 });
    expect((await as(app, u).put("/api/v1/office/target").send({ perWeek: 0 })).status).toBe(400);
    expect((await as(app, u).put("/api/v1/office/target").send({ perWeek: 8 })).status).toBe(400);
  });

  it("scores full Saturday-start weeks in a month against the target", async () => {
    const u = await makeUser();
    // Week 7-13 Nov: 5 office days, meets 3.
    for (const d of ["2026-11-08", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12"])
      await set(u, d, "OFFICE");
    // Week 14-20 Nov: 2 office, 1 home, 1 leave; misses 3.
    await set(u, "2026-11-15", "OFFICE");
    await set(u, "2026-11-16", "OFFICE");
    await set(u, "2026-11-17", "HOME");
    await set(u, "2026-11-18", "LEAVE");
    // Week 21-27 Nov: 3 office, meets 3.
    for (const d of ["2026-11-22", "2026-11-23", "2026-11-24"]) await set(u, d, "OFFICE");
    // Last day of October belongs to a partial week, so it is not in November's count.
    await set(u, "2026-10-31", "OFFICE");

    const res = await as(app, u).get("/api/v1/office?month=2026-11");
    expect(res.status).toBe(200);
    expect(res.body.data.summary).toEqual({
      officeDays: 10,
      homeDays: 1,
      leaveDays: 1,
      weeksMet: 2,
      weeksCounted: 3,
    });
    expect(res.body.data.days.some((d: { date: string }) => d.date === "2026-10-31")).toBe(false);
  });

  it("reports this week's progress relative to today in the user's timezone", async () => {
    const u = await makeUser();
    await set(u, "2026-11-15", "OFFICE");
    await set(u, "2026-11-16", "OFFICE");
    const month = await officeMonth(db, u.user.id, "2026-11", new Date("2026-11-18T06:00:00Z"));
    expect(month.today).toBe("2026-11-18");
    expect(month.thisWeek).toEqual({ start: "2026-11-14", end: "2026-11-20", office: 2, target: 3 });
  });

  it("never shows another user's days", async () => {
    const me = await makeUser();
    await db.user.create({
      data: { email: "other@example.test", passwordHash: "x", preferences: { create: {} } },
    });
    const other = await db.user.findUniqueOrThrow({ where: { email: "other@example.test" } });
    await db.officeDay.create({ data: { userId: other.id, date: new Date("2026-11-09"), status: "OFFICE" } });
    const res = await as(app, me).get("/api/v1/office?month=2026-11");
    expect(res.body.data.days).toEqual([]);
    expect(res.body.data.summary.officeDays).toBe(0);
  });

  it("requires sign-in", async () => {
    const res = await request(app).get("/api/v1/office?month=2026-11");
    expect(res.status).toBe(401);
  });

  it("totals a whole year and breaks it down by month", async () => {
    const u = await makeUser();
    await set(u, "2026-01-05", "OFFICE");
    await set(u, "2026-01-06", "HOME");
    await set(u, "2026-03-10", "OFFICE");
    await set(u, "2026-03-11", "OFFICE");
    await set(u, "2026-12-31", "LEAVE");
    // Outside 2026: must not be counted.
    await set(u, "2025-12-31", "OFFICE");
    await set(u, "2027-01-01", "OFFICE");

    const res = await as(app, u).get("/api/v1/office/year?year=2026");
    expect(res.status).toBe(200);
    expect(res.body.data.year).toBe(2026);
    expect(res.body.data.totals).toEqual({ officeDays: 3, homeDays: 1, leaveDays: 1 });
    expect(res.body.data.months).toHaveLength(12);
    expect(res.body.data.months[0]).toEqual({ month: "2026-01", office: 1, home: 1, leave: 0 });
    expect(res.body.data.months[2]).toEqual({ month: "2026-03", office: 2, home: 0, leave: 0 });
    expect(res.body.data.months[11]).toEqual({ month: "2026-12", office: 0, home: 0, leave: 1 });
  });

  it("rejects a year that is not a number in range", async () => {
    const u = await makeUser();
    expect((await as(app, u).get("/api/v1/office/year?year=abc")).status).toBe(400);
    expect((await as(app, u).get("/api/v1/office/year?year=1999")).status).toBe(400);
  });
});
